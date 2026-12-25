// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Collecting in the field on the phone: a form received from a computer, rows filled in offline with position and photos,
 * checked at once against the form and its rules, and carried back to the computer. A phone may drop the page when the
 * camera opens, so a row being filled in is a draft in IndexedDB from the first change and its photos are stored as soon
 * as they are taken. Rows stay on the phone until the user clears them. A row that has been sent can be changed again: it gets a
 * higher revision and is sent anew, and the computer updates its row instead of skipping it as a second copy. A form may bring the
 * table's rows to complete (`form.prefilled`): they wait on the phone, and only those filled in are sent. A form made for a model's photos brings
 * drawings of its storeys, and each row is then a photo placed on one of them (mobile/photo); one for remarks on a model's plans or for faults in its rooms leaves as BCF (mobile/remark, mobile/fault).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('mobile/field', ['ui/base', 'ui/icons', 'ui/overlays', 'ui/basic', 'platform/storage/idb', 'platform/files', 'engines/sqlite', 'data/field-form', 'mobile/photo', 'platform/storage/handoff', 'mobile/checklist', 'data/exif', 'mobile/remark', 'mobile/fault'],
    (base, icons, overlays, basic, idb, files, sqlite, fieldForm, photoMod, handoff, checklistMod, exif, remarkMod, faultMod) => {
      const { h, t, i18n, replace } = base;
      const { dialog, toast } = overlays;
      const icon = icons.icon;
      const button = basic.button;
      const rowsKey = (formId) => 'mobile.field.rows.' + formId;
      const draftKey = (formId) => 'mobile.field.draft.' + formId;
      const seedKey = (formId) => 'mobile.field.seeded.' + formId;
      /** A row waiting to be sent: not sent yet, and a prefilled row only once it has been filled in. */
      const waiting = (r) => !r.sentAt && (!r.prefilled || (Number(r.revision) || 0) > 0);
      /** A row the form brought, which nobody has filled in yet. */
      const untouched = (r) => !r.sentAt && !waiting(r);
      const photoKey = (name) => 'mfield:' + name;
      /** What the person has put into a row; `start` keeps it as it was when the row was opened. @param {any} e */
      const stampOf = (e) => JSON.stringify([e.raw, (e.photos || []).map((p) => p.name), e.place || null, !!e.moved]);
      /** Whether a row being filled in, or a draft, holds anything that would be lost. @param {any} e */
      const worked = (e) => !!e && (e.start === undefined || stampOf(e) !== e.start);
      const POSITION_OPTIONS = { enableHighAccuracy: true, timeout: 20000, maximumAge: 15000 };
      /** The text of a control point's QR code (ui/kinds/control-plan): the prefix and the point's guid. */
      const KP_PREFIX = 'dataspatium-kp:';
      /** The guid in a control point's QR code, or null. @param {string} text */
      const pointOfCode = (text) => { const m = /^dataspatium-kp:([0-9a-f-]{36})$/i.exec(String(text || '').trim()); return m ? m[1].toLowerCase() : null; };

      async function loadRows(formId) { return (await idb.getSetting(rowsKey(formId), [])) || []; }
      /** What this page has read or kept of each form's rows, so that a row another tab has kept stands (platform/storage/idb listKeeper). */
      const keepers = new Map();
      function keeperOf(formId) { if (!keepers.has(formId)) keepers.set(formId, idb.listKeeper(rowsKey(formId), (r) => String(r && r.id))); return keepers.get(formId); }
      async function saveRows(formId, rows) { await keeperOf(formId).save(rows); }
      async function dropPhotos(photos) { for (const p of photos || []) await idb.deleteBlob(photoKey(p.name)); }

      /** Where and when a photo was taken by its own file; null for what it does not say readably. @param {Blob} file @returns {Promise<{at: {lat: number, lon: number}|null, taken: string|null}>} */
      async function saidIn(file) {
        try {
          const { lat, lon, dateTimeOriginal, offsetOriginal } = /** @type {any} */ (exif.parse(await file.slice(0, 256 * 1024).arrayBuffer()) || {});
          // Without an offset the camera's clock is taken for the phone's; a time to come is a clock set wrong.
          const time = dateTimeOriginal ? new Date(dateTimeOriginal.replace(' ', 'T') + (offsetOriginal || '')).getTime() : NaN;
          return {
            // Zero and zero is what a camera without a fix writes.
            at: Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon) ? { lat, lon } : null,
            taken: Number.isFinite(time) && time < Date.now() + 86400000 ? new Date(time).toISOString() : null,
          };
        } catch (err) { D.log('field', 'exif', err); return { at: null, taken: null }; }
      }

      /** The picture formats every computer opens, by their first bytes; a phone's own HEIC is not one of them. @type {[string, string, RegExp][]} */
      const OPEN_PICTURES = [['image/jpeg', 'jpg', /^\xff\xd8\xff/], ['image/png', 'png', /^\x89PNG/], ['image/webp', 'webp', /^RIFF[^]{4}WEBP/], ['image/gif', 'gif', /^GIF8/]];
      /** As many pixels as every iPhone's canvas holds; one that is too large stays empty without an error. */
      const CANVAS_AREA = 4096 * 4096;
      /** A photo's type and file ending by its contents, and whether every computer opens it. @param {Blob} file */
      async function pictureType(file) {
        const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 12).arrayBuffer()));
        const known = OPEN_PICTURES.find(([, , starts]) => starts.test(head));
        if (known) return { type: known[0], ext: known[1], open: true };
        const brand = (/^[^]{4}ftyp([^]{4})/.exec(head) || [])[1] || '';
        if (brand === 'avif') return { type: 'image/avif', ext: 'avif', open: false };
        if (/^(hei|hev|mif1|msf1)/.test(brand)) return { type: 'image/heic', ext: 'heic', open: false };
        const sub = (/^image\/([a-z0-9]+)/.exec(file.type || '') || [])[1] || '';
        return { type: file.type || 'application/octet-stream', ext: sub || (/\.([a-z0-9]{1,5})$/i.exec(/** @type {any} */ (file).name || '') || [])[1] || 'bin', open: false };
      }
      /** A decoded picture as JPEG, or null when the canvas could not hold it. @param {ImageBitmap} bitmap @param {number} ratio @param {number} quality */
      async function jpegOf(bitmap, ratio, quality) {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * ratio)); canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
        const g = canvas.getContext('2d');
        g.fillStyle = 'white'; g.fillRect(0, 0, canvas.width, canvas.height);
        g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        if (g.getImageData(0, 0, 1, 1).data[3] !== 255) return null;
        return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      }
      /**
       * A photo no larger than the form asks for, in a format every computer opens. A form that asks for the original gets the file
       * untouched when it is JPEG, PNG, WebP or GIF; an iPhone's HEIC becomes a JPEG in full size (P-582), since the computer the row
       * goes to seldom opens HEIC and the phone always does. What the browser cannot decode is kept as it is, under its own type and name.
       * @param {Blob} file @param {number} maxSide 0 keeps the original
       * @returns {Promise<{blob: Blob, type: string, ext: string}>}
       */
      async function scalePhoto(file, maxSide) {
        const is = await pictureType(file);
        const original = { blob: file, type: is.type, ext: is.ext };
        if (!maxSide && is.open) return original;
        try {
          const bitmap = await createImageBitmap(file);
          try {
            const ratio = maxSide ? Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height)) : 1;
            if (ratio >= 1 && is.type === 'image/jpeg') return original;
            const quality = maxSide ? 0.85 : 0.95;
            const blob = (await jpegOf(bitmap, ratio, quality)) || (await jpegOf(bitmap, Math.min(ratio, Math.sqrt(CANVAS_AREA / (bitmap.width * bitmap.height)) * 0.999), quality));
            return blob ? { blob, type: 'image/jpeg', ext: 'jpg' } : original;
          } finally { bitmap.close(); }
        } catch (err) { D.log('field', 'photo kept unscaled', err); return original; }
      }

      /** Whether the page can be kept for use without a network at all: known at once, so that nothing is said and taken back. */
      const canKeep = () => location.protocol !== 'file:' && 'serviceWorker' in navigator && 'caches' in globalThis;
      /**
       * Ask for every file the page has used through the service worker, so that it keeps them for use without a network.
       * @param {{urls?: string[], wait?: number}} [options] @returns {Promise<'ready'|'pending'|'local'>}
       */
      async function prepareOffline(options = {}) {
        if (!canKeep()) return 'local';
        const wait = options.wait === undefined ? 4000 : options.wait;
        if (!navigator.serviceWorker.controller) {
          await new Promise((resolve) => {
            const timer = setTimeout(resolve, wait);
            navigator.serviceWorker.addEventListener('controllerchange', () => { clearTimeout(timer); resolve(undefined); }, { once: true });
          });
        }
        if (!navigator.serviceWorker.controller) return 'pending';
        const here = location.href.split('#')[0];
        const used = performance.getEntriesByType('resource').map((e) => e.name).filter((url) => url.startsWith(location.origin) && !/\/inbox\//.test(url));
        const urls = options.urls || Array.from(new Set(used.concat([here, new URL('./', here).href])));
        let missing = 0;
        for (const url of urls) {
          try {
            await fetch(url, { credentials: 'same-origin' });
            let hit = await caches.match(url);
            for (let i = 0; i < 20 && !hit; i++) { await new Promise((r) => setTimeout(r, 50)); hit = await caches.match(url); }
            if (!hit) missing++;
          } catch (err) { D.log('field', 'not kept for offline use', url, err); missing++; }
        }
        return missing ? 'pending' : 'ready';
      }

      class Field {
        /**
         * @param {any} app the mobile app @param {{listBundles: () => Promise<any[]>, removeBundle: (id: string) => Promise<void>}} store
         */
        constructor(app, store) {
          this.app = app;
          this.store = store;
          this.bundle = null;
          this.form = null;
          this.rows = [];
          this.draft = null;
          this.edit = null;
          this.counts = new Map();
          /** The forms with a row begun and not kept. @type {Set<string>} */
          this.begun = new Set();
          this.engine = null;
          this.checker = null;
          this.offline = null;
          this.keeps = canKeep();
          this.urls = [];
          this.els = null;
          /** Whether a row is being left: its draft is on its way to the phone's memory. */
          this.leaving = false;
          /** The place of a photo on a storey's drawing, for a form made for a model. */
          this.photo = new photoMod.PhotoPlace(this);
          /** The elements and questions of a form with checklists (P-336). */
          this.site = new checklistMod.SiteChecklist(this);
          /** The remarks of a form with a model's plans (P-2548). */
          this.remark = new remarkMod.PlanRemark(this);
        }
        forms() { return this.app.state.bundles.filter((b) => b.kind === 'form'); }
        async refresh() {
          for (const b of this.forms()) {
            const rows = await loadRows(b.form.id);
            // The rows a form brings are kept when it is opened first: until then they are counted from the form itself.
            const news = await this.unseeded(b.form, rows);
            this.counts.set(b.form.id, { all: rows.length + news.length, unsent: rows.filter(waiting).length, blank: rows.filter(untouched).length + news.length });
            if (worked(await idb.getSetting(draftKey(b.form.id), null))) this.begun.add(b.form.id); else this.begun.delete(b.form.id);
          }
        }
        /** A form has arrived: the newest copy replaces an older one, rows stay, and the phone gets ready to work offline. */
        async adopt(meta) {
          if (meta.kind !== 'form') return;
          for (const b of this.forms()) if (b.id !== meta.id && b.form.id === meta.form.id) await this.store.removeBundle(b.id);
          this.app.state.bundles = await this.store.listBundles();
          await this.refresh();
          // A browser may ask the user about this and never answer until they do, so nothing waits for it.
          if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch((err) => D.log('field', 'persist', err));
          this.getReady();
        }
        /**
         * Everything the phone will need without a network: SQLite for the rules, the reader of a control point's code where the
         * browser has none, then every file kept by the service worker.
         * A new version of the app brings an empty cache, so this runs at each start while there are forms on the phone.
         */
        getReady() {
          this.ensureEngine()
            .catch((err) => D.log('field', 'engine', err))
            .then(() => (D.capabilities.serviceWorker && this.forms().some((b) => b.form && (b.form.controlPlan || b.form.checklist || b.form.faults)) ? D.require('ui/share/qr-scan').prepare() : undefined))
            .catch((err) => D.log('field', 'qr', err))
            .then(() => prepareOffline())
            .then((state) => { this.offline = state; if (this.app.state.screen === 'field') this.app.render(); })
            .catch((err) => { D.log('field', 'offline', err); this.offline = 'pending'; if (this.app.state.screen === 'field') this.app.render(); });
        }

        // ---- the rules ----
        async ensureEngine() {
          if (!this.engine) { const engine = new sqlite.SqliteEngine(); await engine.start(); this.engine = engine; }
          return this.engine;
        }
        async ensureChecker() {
          if (this.checker && this.checker.formId === (this.form && this.form.id)) return this.checker;
          if (!this.form) return null;
          await this.ensureEngine();
          await this.engine.open();
          const checker = await fieldForm.createChecker(this.engine, this.form);
          this.checker = Object.assign(checker, { formId: this.form.id });
          return this.checker;
        }
        rowValues(values, row) {
          const p = fieldForm.positionNames(this.form);
          const position = row.position;
          return Object.assign({}, values, position ? { [p.lat]: position.lat, [p.lon]: position.lon, noggrannhet_m: position.accuracy } : {}, { [fieldForm.ID_COLUMN]: row.id, insamlad: row.createdAt, insamlad_av: this.deviceName() });
        }
        async checkRules(values, row) {
          if (!(this.form.rules || []).length) return [];
          try {
            const checker = await this.ensureChecker();
            const others = this.rows.filter((r) => r.id !== row.id).map((r) => this.rowValues(r.values, r));
            return await checker.check(this.rowValues(values, row), others);
          } catch (err) { D.log('field', 'rules left to the computer', err); return []; }
        }
        deviceName() { const id = this.app.state.identity; return (id && id.name) || ''; }

        // ---- opening ----
        async open(bundle) {
          this.bundle = bundle;
          this.form = bundle.form;
          this.checker = null;
          // Faults in the rooms take the place of the remarks on the plan (P-2549).
          this.remark = this.form.faults ? new faultMod.FaultReport(this) : new remarkMod.PlanRemark(this);
          this.site.element = null; this.site.filter = '';
          this.rows = await loadRows(this.form.id); keeperOf(this.form.id).seen(this.rows, true);
          await this.seed();
          this.draft = await idb.getSetting(draftKey(this.form.id), null);
          this.app.go('field');
          if (this.offline !== 'ready') this.getReady();
        }
        /** The rows as they are now, kept, for what writes them outside a row's own page (mobile/checklist). */
        async keepRows() { await saveRows(this.form.id, this.rows); await this.refresh(); }
        newRow(previous) {
          const raw = {};
          for (const f of this.form.fields) raw[f.name] = previous && f.sticky ? previous[f.name] : '';
          this.startEdit({ id: fieldForm.newId('rad'), createdAt: new Date().toISOString(), raw, position: null, photos: [], place: null, isNew: true });
          if (this.form.position !== 'off') this.getPosition();
        }
        /** The rows a copy of a form brings that the phone does not have yet; none once they have been taken in. @param {any} form @param {any[]} rows the phone's @returns {Promise<any[]>} */
        async unseeded(form, rows) {
          const list = Array.isArray(form.prefilled) ? form.prefilled : [];
          if (!list.length || (await idb.getSetting(seedKey(form.id), '')) === String(form.compiledAt || '')) return [];
          const have = new Set(rows.map((r) => r.id)); return list.filter((p) => !have.has(p.id));
        }
        /** The rows a form brought to complete, once per copy of the form; rows the phone has already are left as they are. */
        async seed() {
          const stamp = String(this.form.compiledAt || '');
          if (!(this.form.prefilled || []).length || (await idb.getSetting(seedKey(this.form.id), '')) === stamp) return;
          for (const p of await this.unseeded(this.form, this.rows)) this.rows.push({ id: p.id, createdAt: p.createdAt || null, values: Object.assign({}, p.values), position: p.position || null, photos: [], warnings: [], prefilled: true, revision: 0, base: Number(p.base) || 0, was: [fieldForm.saidBy(p)] });
          await saveRows(this.form.id, this.rows);
          await idb.setSetting(seedKey(this.form.id), stamp);
          await this.refresh();
        }
        openRow(row) {
          const raw = {};
          for (const f of this.form.fields) { const v = row.values[f.name]; raw[f.name] = v === null || v === undefined ? '' : v; }
          this.startEdit({ sentAt: row.sentAt || null, revision: Number(row.revision) || 0, base: Number(row.base) || 0, prefilled: !!row.prefilled, id: row.id, createdAt: row.createdAt || new Date().toISOString(), noTime: !row.createdAt, timeFrom: row.timeFrom || '', timeBefore: row.timeBefore || null, raw, position: row.position, photos: (row.photos || []).slice(), place: row.place ? Object.assign({}, row.place) : null, lens: row.lens || null, isNew: false });
        }
        /**
         * Opens a row, or a new one (id null), without losing the draft of another: the person says whether it may go. The draft of the
         * same row is what opens. @param {string|null} id @param {() => void} open @returns {Promise<void>}
         */
        async begin(id, open) {
          const d = this.draft;
          if (!worked(d)) { open(); return; }
          if (d.id === id) { this.resumeDraft(); return; }
          const name = this.rowSummary({ values: d.raw });
          if (!(await dialog.confirm(t('field.draft.replace', { name }), { danger: true, okLabel: t('field.draft.drop') }))) return;
          const kept = new Set(((this.rows.find((r) => r.id === d.id) || {}).photos || []).map((p) => p.name));
          await this.clearDraft();
          await dropPhotos((d.photos || []).filter((p) => !kept.has(p.name)));
          open();
        }
        resumeDraft() { if (this.draft) this.startEdit(this.draft); }
        /** A new row for a control point (KPL-8): the point chosen, the rest to fill in. @param {string} guid */
        newRowFor(guid) {
          this.newRow();
          if (this.edit) { this.edit.raw.punkt = guid; this.edit.start = stampOf(this.edit); this.app.render(); }
        }
        /** The control point a QR code on the site names; a code for another plan says so. */
        async scanPoint() {
          const text = await this.app.scanText((x) => !!pointOfCode(x), t('controlplan.m.scan.hint'));
          const guid = pointOfCode(text || '');
          if (!guid) return;
          const point = ((this.form.controlPlan || {}).points || []).find((p) => p.guid === guid);
          if (!point) { toast.show(t('controlplan.m.unknown'), { kind: 'warn' }); return; }
          await this.begin(null, () => this.newRowFor(guid));
        }
        /** The control point of the row being filled in, or null. */
        pointOf(guid) { return ((this.form && this.form.controlPlan) ? this.form.controlPlan.points : []).find((p) => p.guid === guid) || null; }
        /**
         * The control points of the plan by stage, each with how many rows the phone has for it; a press starts a row for it.
         * A QR code on the site does the same.
         */
        pointsCard() {
          const plan = this.form && this.form.controlPlan;
          if (!plan || !Array.isArray(plan.points) || !plan.points.length) return null;
          const done = new Map();
          for (const r of this.rows) { const g = r.values && r.values.punkt; if (g) done.set(g, (done.get(g) || 0) + 1); }
          const stages = new Map();
          for (const p of plan.points) { const key = p.stage || ''; if (!stages.has(key)) stages.set(key, []); stages.get(key).push(p); }
          const groups = Array.from(stages.entries()).map(([stage, list]) => h('div', { class: 'dm-stack-xs', 'data-kp-stage': stage },
            h('h3', { text: stage || t('controlplan.m.nostage') }),
            h('div', { class: 'dm-m-list' }, list.map((p) => {
              const n = done.get(p.guid) || 0;
              const sub = [p.kindLabel, p.who, p.due, n ? t('controlplan.m.rows', { n: i18n.formatNumber(n) }) : ''].filter(Boolean).join(' · ');
              const item = this.app.item(icon(n ? 'circle-check' : 'square', 20), p.title, sub, () => this.begin(null, () => this.newRowFor(p.guid)));
              item.setAttribute('data-kp-point', p.guid);
              return item;
            }))));
          return h('section', { class: 'dm-m-card', 'data-kp-points': '' }, h('h2', { text: t('controlplan.m.points') }),
            this.app.canScan() ? h('div', { class: 'dm-m-actions' }, button({ label: t('controlplan.m.scan'), icon: 'qr-code', title: t('controlplan.m.scan.hint'), onClick: () => this.scanPoint().catch((err) => this.app.fail(err)) })) : null,
            ...groups);
        }
        /** Over a row for a control point: what is checked, against what and how. */
        pointHead(e) {
          const p = e && e.raw && e.raw.punkt ? this.pointOf(String(e.raw.punkt)) : null;
          if (!p) return null;
          return h('section', { class: 'dm-m-card', 'data-kp-head': p.guid }, h('h2', { text: p.title }),
            p.requirement ? h('p', { text: t('controlplan.bcf.requirement', { text: p.requirement }) }) : null,
            p.method ? h('p', { class: 'dm-help', text: t('controlplan.bcf.method', { text: p.method }) }) : null,
            [p.who, p.stage, p.due].filter(Boolean).length ? h('p', { class: 'dm-help', text: [p.who, p.stage, p.due].filter(Boolean).join(' · ') }) : null);
        }
        startEdit(state) {
          this.clearUrls();
          this.edit = Object.assign({ showAll: false, touched: {}, accept: false, broken: [], positionBusy: false, positionError: '' }, state);
          if (this.edit.start === undefined && state !== this.draft) this.edit.start = stampOf(this.edit);
          this.app.go('fieldrow');
        }
        clearUrls() { for (const url of this.urls) URL.revokeObjectURL(url); this.urls = []; }
        async saveDraft() {
          const e = this.edit;
          if (!e) return;
          // A row opened and left as it was is no draft.
          if (!worked(e)) { if (this.draft && this.draft.id === e.id) await this.clearDraft(); return; }
          this.draft = { start: e.start, moved: !!e.moved, id: e.id, createdAt: e.createdAt, sentAt: e.sentAt || null, revision: Number(e.revision) || 0, base: Number(e.base) || 0, prefilled: !!e.prefilled, raw: e.raw, position: e.position, photos: e.photos, ownPlace: !!e.ownPlace, placeBefore: e.placeBefore || null, timeFrom: e.timeFrom || '', timeBefore: e.timeBefore || null, ownTime: !!e.ownTime, noTime: !!e.noTime, place: e.place || null, lens: e.lens || null, storeyName: e.storeyName || '', isNew: e.isNew };
          await idb.setSetting(draftKey(this.form.id), this.draft);
        }
        async clearDraft() { this.draft = null; await idb.setSetting(draftKey(this.form.id), null); }
        async discardRow() {
          const e = this.edit;
          if (!e) return;
          if (!(await dialog.confirm(this.remark.say('field.row.discard.confirm'), { danger: true }))) return;
          const kept = new Set(((this.rows.find((r) => r.id === e.id) || {}).photos || []).map((p) => p.name));
          // The photos go last, here and below: a page closed in between leaves no row without its pictures.
          await this.clearDraft();
          await dropPhotos(e.photos.filter((p) => !kept.has(p.name)));
          this.edit = null;
          this.clearUrls();
          this.app.go('field');
        }
        async deleteRow() {
          const e = this.edit;
          if (!e) return;
          if (!(await dialog.confirm(this.remark.say('field.row.delete.confirm'), { danger: true }))) return;
          this.rows = this.rows.filter((r) => r.id !== e.id);
          await saveRows(this.form.id, this.rows);
          await this.clearDraft();
          await dropPhotos(e.photos);
          await this.refresh();
          this.edit = null;
          this.clearUrls();
          this.app.go('field');
        }

        // ---- position and photos ----
        getPosition() {
          const e = this.edit;
          if (!e) return;
          const geo = this.app.options.geolocation || navigator.geolocation;
          if (!geo) { e.positionError = t('field.position.unsupported'); this.showPosition(); return; }
          e.positionBusy = true; e.positionError = '';
          const ask = e.positionAsk = (e.positionAsk || 0) + 1;
          this.showPosition();
          geo.getCurrentPosition((p) => {
            // A photo's place taken meanwhile stands.
            if (e.positionAsk !== ask) return;
            e.positionBusy = false;
            e.position = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, time: new Date(p.timestamp || Date.now()).toISOString(), from: 'phone' };
            // The answer can come after the row was closed or another opened: it then belongs to that row alone.
            if (this.edit !== e) return;
            this.showPosition();
            this.changed();
          }, (err) => {
            if (e.positionAsk !== ask) return;
            e.positionBusy = false;
            e.positionError = t(err && err.code === 1 ? 'field.position.denied' : err && err.code === 3 ? 'field.position.timeout' : 'field.position.unavailable');
            if (this.edit === e) this.showPosition();
          }, POSITION_OPTIONS);
        }
        /** The first photo of the row whose file says where it was taken. */
        placedPhoto() { return this.edit.photos.find((p) => p.at) || null; }
        fromPhoto() { const p = this.edit.position; return !!p && p.from === 'photo'; }
        /** The row's place is where the photo was taken; the one it had is kept, should the photo be taken away. */
        usePhotoPlace() {
          const e = this.edit; const photo = this.placedPhoto();
          if (!photo) return;
          if (e.position && !this.fromPhoto()) e.placeBefore = e.position;
          e.positionAsk = (e.positionAsk || 0) + 1; e.positionBusy = false; e.positionError = '';
          e.position = { lat: photo.at.lat, lon: photo.at.lon, accuracy: null, from: 'photo', photo: photo.name };
          this.showPosition();
        }
        /** The phone's place; pressed when a photo gives another, it stands also when more photos are chosen. */
        usePhonePlace() { this.edit.moved = true; if (this.placedPhoto()) this.edit.ownPlace = true; this.getPosition(); }
        /**
         * @param {Iterable<File>} picked
         * @param {boolean} [chosen] among the pictures the phone has: taken elsewhere perhaps, so the row's place is the photo's when the
         *   file has it. A row that came with a place, or was kept with one, keeps it and offers the photo's.
         */
        async addPhotos(picked, chosen = false) {
          const e = this.edit;
          if (!e) return;
          for (const file of picked) {
            if (e.photos.length >= (this.form.maxPhotos || 5)) { toast.show(t('field.photo.max', { n: this.form.maxPhotos || 5 }), { kind: 'warn' }); break; }
            if (this.photo.active()) await this.photo.usePhoto(file);
            const scaled = await scalePhoto(file, this.form.photoMaxSide === undefined ? 2048 : this.form.photoMaxSide);
            const taken = (e.photoSeq = (e.photoSeq || 0) + 1);
            // A name of its own for every picture, also when a row is opened again: the computer knows a photo by it (G808).
            const name = `${e.id}-${e.photos.length + 1}-${taken}-${Date.now().toString(36)}.${scaled.ext}`;
            await idb.saveBlob(photoKey(name), await scaled.blob.arrayBuffer());
            const entry = /** @type {any} */ ({ name, size: scaled.blob.size, type: scaled.type });
            const wants = { place: this.form.position !== 'off', time: !!this.form.photoTime };
            if (chosen && (wants.place || wants.time)) {
              const said = await saidIn(file); entry.chosen = true;
              if (wants.place) entry.at = said.at;
              if (wants.time) entry.taken = said.taken;
            }
            e.photos.push(entry);
            if (this.edit !== e || !entry.chosen) continue;
            const news = [];
            if (wants.place) { if (entry.at && !e.ownPlace && !this.fromPhoto() && (e.isNew || !e.position)) { this.usePhotoPlace(); news.push(t('field.position.photo.taken')); } else if (!entry.at && !this.fromPhoto()) news.push(this.noPlaceText()); }
            if (wants.time) { if (entry.taken && !e.ownTime && !e.timeFrom && (e.isNew || e.noTime)) { this.usePhotoTime(); news.push(t('field.time.photo.taken')); } else if (!entry.taken && !e.timeFrom) news.push(this.noTimeText()); }
            if (news.length) toast.show(news.join(' '));
          }
          this.showPosition();
          this.showTime();
          await this.changed();
          this.showPhotos();
        }
        async removePhoto(name) {
          const e = this.edit;
          if (!e) return;
          e.photos = e.photos.filter((p) => p.name !== name);
          e.removed = (e.removed || []).concat([name]);
          // The place goes with the photo that gave it.
          if (this.fromPhoto() && e.position.photo === name) {
            if (this.placedPhoto()) this.usePhotoPlace();
            else if (e.placeBefore) e.position = e.placeBefore;
            else if (e.isNew) { e.position = null; this.getPosition(); }
          }
          // So does the time.
          if (e.timeFrom === name) { if (this.datedPhoto()) this.usePhotoTime(); else if (e.timeBefore) { e.createdAt = e.timeBefore; e.timeFrom = ''; } }
          this.showPosition();
          this.showTime();
          await this.changed();
          this.showPhotos();
        }
        /** The first photo of the row whose file says when it was taken; only when the form takes the time from a photo (`photoTime`). */
        datedPhoto() { return this.edit.photos.find((p) => p.taken) || null; }
        /** The row's time is when the photo was taken; the one it had is kept, should the photo be taken away. */
        usePhotoTime() {
          const e = this.edit; const photo = this.datedPhoto();
          if (!photo) return;
          if (!e.timeFrom) e.timeBefore = e.createdAt;
          e.createdAt = photo.taken; e.timeFrom = photo.name;
          this.showTime();
        }
        /** The phone's time, when the row was begun; chosen when a photo gives another, it stands also when more photos are chosen. */
        usePhoneTime() {
          const e = this.edit;
          e.moved = true; e.ownTime = true; e.createdAt = e.timeBefore || new Date().toISOString(); e.timeFrom = '';
          this.showTime();
        }
        /** Photos for the row, from the camera or among the pictures the phone has: the same way in for both. @param {boolean} camera */
        pickPhotos(camera) {
          const input = /** @type {HTMLInputElement} */ (h('input', { type: 'file', accept: 'image/*', capture: camera ? 'environment' : null, multiple: '', hidden: '' }));
          input.addEventListener('change', () => { this.addPhotos(Array.from(input.files || []), !camera).catch((err) => this.app.fail(err)); });
          input.click();
        }

        // ---- checking and saving ----
        changed() {
          const e = this.edit;
          if (!e) return Promise.resolve();
          e.accept = false; e.broken = [];
          this.showErrors();
          return this.saveDraft();
        }
        check() {
          const e = this.edit;
          const res = fieldForm.validate(this.form, e.raw, { position: e.position, photos: e.photos.length, place: this.photo.active() ? e.place || null : undefined });
          if (this.remark.active() && !e.place) { res.ok = false; res.errors.__place = this.remark.say('field.err.place'); }
          return res;
        }
        showErrors() {
          const e = this.edit; const els = this.els;
          if (!e || !els) return;
          const res = this.check();
          for (const f of this.form.fields) {
            const shown = e.showAll || e.touched[f.name];
            const broken = e.broken.find((r) => r.columns && r.columns.includes(f.name));
            const message = (shown && res.errors[f.name]) || (broken && broken.text) || '';
            const el = els.errors[f.name];
            if (el) { el.textContent = message; el.hidden = !message; }
            if (els.inputs[f.name]) els.inputs[f.name].toggleAttribute('data-invalid', !!message);
          }
          if (els.positionError) { const m = e.showAll ? res.errors.__position || '' : ''; els.positionError.textContent = m; els.positionError.hidden = !m; }
          if (els.photoError) { const m = e.showAll ? res.errors.__photo || '' : ''; els.photoError.textContent = m; els.photoError.hidden = !m; }
          for (const p of [this.photo, this.remark]) if (p.active()) p.showError(e.showAll ? res.errors.__place || '' : '');
          if (els.rules) {
            const other = e.broken.filter((r) => !(r.columns && r.columns.some((c) => this.form.fields.some((f) => f.name === c))));
            replace(els.rules, other.map((r) => h('p', { class: 'dm-field-error', role: 'alert', text: r.text })));
          }
          if (els.acceptNote) els.acceptNote.hidden = !e.accept;
        }
        /** Brings the first message into view: a long form's save button is far below the field that lacks something. @returns {HTMLElement|null} the marked field */
        showFirstError() {
          const first = Array.from(this.app.root.querySelectorAll('.dm-field-error')).find((el) => !el.hidden && el.textContent);
          const field = first ? first.parentElement || first : null;
          if (field) field.scrollIntoView({ block: 'center' });
          return field;
        }
        /** What still stops the row, by the fields' own names, for a second press on Spara (J175). @param {Record<string, string>} errors */
        missing(errors) {
          const names = this.form.fields.filter((f) => errors[f.name]).map((f) => f.label || f.name);
          for (const [key, label] of [['__position', 'field.position'], ['__photo', 'field.photos'], ['__place', 'field.err.place']]) if (errors[key]) names.push(this.remark.say(label).replace(/\.$/, ''));
          return names;
        }
        /** Says once why the row was not saved, clear of the field it speaks of. @param {string} text */
        stopped(text) { const field = this.showFirstError(); toast.clearPassing(); toast.show(text, { kind: 'warn', clearOf: field }); }
        /**
         * Validate and keep the row. Errors in the form stop it; a broken rule stops it once, and a second press keeps the
         * row with the rule noted, since the person standing in the field may know better than the rule.
         * @param {boolean} [another] start a new row afterwards
         */
        async saveRow(another) {
          const e = this.edit;
          if (!e || e.saving) return;
          e.saving = true; let again = false;
          try {
            e.showAll = true;
            // The rules and the phone's memory may take their time, and the person writes on meanwhile: what is new is then kept too.
            const said = stampOf(e);
            const res = this.check();
            this.showErrors();
            if (!res.ok) { this.stopped(e.told ? t('field.err.still', { list: this.missing(res.errors).join(', ') }) : t('field.err.fix')); e.told = true; return; }
            const row = { id: e.id, createdAt: e.createdAt, updatedAt: new Date().toISOString(), values: res.values, position: e.position, photos: e.photos.slice(), warnings: [] };
            // A row sent before, or brought by the form, goes again as a new revision of the same row; the computer updates it.
            // Sent while it was open here, it is a change of what the computer has.
            const was = this.rows.find((r) => r.id === e.id); const revision = Math.max(Number(e.revision) || 0, Number(was && was.revision) || 0);
            if (e.sentAt || (was && was.sentAt) || e.prefilled) row.revision = revision + 1; else if (revision) row.revision = revision;
            if (e.prefilled) row.prefilled = true;
            // The time the row was begun stays with it on the phone, for Ta telefonens tid when it is opened again.
            if (e.timeFrom) { row.timeFrom = e.timeFrom; row.timeBefore = e.timeBefore || null; }
            // How many changes the computer had made to the row when it came: another phone's later change makes this one a conflict (IB-17).
            if (e.base) row.base = e.base;
            // What the computer had, and has been told since: its own later change is then told from this phone's (P-2595).
            if (was && was.was) row.was = was.was;
            if ((this.photo.active() || this.remark.active()) && e.place) { row.place = Object.assign({}, e.place); row.lens = e.lens || null; }
            const broken = await this.checkRules(res.values, row);
            if (stampOf(e) !== said) { again = true; return; }
            if (broken.length && !e.accept) {
              e.broken = broken; e.accept = true;
              this.showErrors();
              this.stopped(t('field.err.rules', { n: broken.length }));
              return;
            }
            row.warnings = broken.map((r) => r.id);
            const at = this.rows.findIndex((r) => r.id === row.id);
            if (at >= 0) this.rows[at] = row; else this.rows.unshift(row);
            await saveRows(this.form.id, this.rows);
            if (stampOf(e) !== said) { again = true; return; }
            await dropPhotos((e.removed || []).map((name) => ({ name })));
            await this.clearDraft();
            await this.refresh();
            this.clearUrls();
            this.edit = null;
            toast.show(this.remark.say('field.row.saved'), { kind: 'ok' });
            if (another) this.newRow(res.values); else this.app.go('field');
          } finally { e.saving = false; if (again) await this.saveRow(another); }
        }

        // ---- sending ----
        async packages(rows, form = this.form) {
          if (form.faults) return new faultMod.FaultReport(this).packages(rows, form, (name) => idb.loadBlob(photoKey(name)));
          if (form.remarks) return this.remark.packages(rows, form, (name) => idb.loadBlob(photoKey(name)));
          const parts = fieldForm.batches(rows);
          const out = [];
          for (let i = 0; i < parts.length; i++) {
            const pack = await fieldForm.packRows(form, parts[i], (name) => idb.loadBlob(photoKey(name)), { device: this.deviceName(), part: i + 1, parts: parts.length });
            // By chance and not by the clock: two forms packed in the same millisecond go in one sending, which tells them apart by id.
            out.push({ id: fieldForm.newId('fb'), name: pack.name, type: 'application/zip', data: pack.blob, kind: 'field', rows: parts[i].map((r) => ({ id: r.id, updatedAt: r.updatedAt, revision: Number(r.revision) || 0 })) });
          }
          await this.noted(form.id, rows);
          return out;
        }
        /** Rows on their way remember what they said, before anybody knows whether they came: the computer tells which of them it has (P-2595). @param {string} formId @param {any[]} sent */
        async noted(formId, sent) {
          const went = new Map(sent.filter((r) => fieldForm.stampOf(r)).map((r) => [r.id, fieldForm.saidBy(r, fieldForm.stampOf(r))])); if (!went.size) return;
          const rows = await loadRows(formId); keeperOf(formId).seen(rows, true);
          for (const r of rows) if (went.has(r.id)) r.was = fieldForm.remember(r.was, went.get(r.id));
          await saveRows(formId, rows);
          if (this.form && this.form.id === formId) this.rows = rows;
        }
        /** @param {string} formId @param {Array<string|{id: string, updatedAt?: string, revision: number}>} packed the rows as they went, or their ids: one changed since is still to be sent, as a change of what went */
        async markSent(formId, packed) {
          const went = new Map(packed.map((r) => (typeof r === 'string' ? [r, null] : [r.id, r])));
          const now = new Date().toISOString();
          const rows = await loadRows(formId); keeperOf(formId).seen(rows, true);
          for (const r of rows) { const p = went.get(r.id); if (p === undefined) continue; if (!p && fieldForm.stampOf(r)) r.was = fieldForm.remember(r.was, fieldForm.saidBy(r, fieldForm.stampOf(r))); if (!p || r.updatedAt === p.updatedAt) r.sentAt = now; else r.revision = Math.max(Number(r.revision) || 0, p.revision + 1); }
          await saveRows(formId, rows);
          if (this.form && this.form.id === formId) this.rows = rows;
          await this.refresh();
        }
        /** @param {{all?: boolean}} [options] */
        async send(options = {}) {
          const form = this.form;
          const pending = options.all ? this.rows.filter((r) => r.sentAt || waiting(r)) : this.rows.filter(waiting);
          if (!pending.length) { toast.show(t('field.send.none'), { kind: 'info' }); return; }
          const item = this.queued(form, !!options.all);
          const session = this.app.state.session;
          if (session && session.state === 'connected') {
            const built = await item.build();
            if (!built.items.length) return;
            const res = await this.app.sendItems(built.items);
            if (res) await built.done(res);
            this.app.go('field');
            return;
          }
          await this.app.enqueue(item);
        }
        /** A form's rows as they wait for the computer (mobile/app): packed when it is there, the rows waiting then, whichever form is open. @param {any} form @param {boolean} all those already sent too */
        queued(form, all) {
          const build = async () => {
            const items = await this.packages((await loadRows(form.id)).filter((r) => waiting(r) || (all && r.sentAt)), form);
            return { items, done: (res) => this.markSent(form.id, items.filter((it) => res.confirmed.includes(it.id)).flatMap((it) => it.rows)) };
          };
          return { id: 'form:' + form.id, title: form.title, name: form.title, all, build };
        }
        /**
         * The rows to the app on this device (KPL-19): the same files as to a computer, put where the app takes them in Enheter
         * (*Ta emot från Mobil här*), for the phone that signs in to the server with the whole app (F505 a). No network.
         */
        async toLocalApp() {
          const pending = this.rows.filter(waiting);
          const rows = pending.length ? pending : this.rows.filter((r) => r.sentAt);
          if (!rows.length) { toast.show(t('field.send.none'), { kind: 'info' }); return; }
          const items = await this.packages(rows);
          // The person said no in the review of what leaves the phone.
          if (!items.length) return;
          for (const it of items) await handoff.put('app', it.data, it.name, { kind: it.kind, label: this.form.title });
          await this.markSent(this.form.id, items.flatMap((it) => it.rows));
          toast.show(this.remark.say('field.local.sent', { n: i18n.formatNumber(rows.length) }), { kind: 'ok' });
          this.app.render();
        }
        /** The rows as files through the system's share sheet, or as downloads where there is none. */
        async shareFile() {
          const pending = this.rows.filter(waiting);
          const rows = pending.length ? pending : this.rows.filter((r) => r.sentAt);
          if (!rows.length) { toast.show(t('field.send.none'), { kind: 'info' }); return; }
          const items = await this.packages(rows);
          // The person said no in the review of what leaves the phone.
          if (!items.length) return;
          const list = items.map((it) => new File([it.data], it.name, { type: it.type }));
          if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: list })) {
            try {
              await navigator.share({ files: list, title: this.form.title });
              await this.markSent(this.form.id, items.flatMap((it) => it.rows));
              this.app.render();
            } catch (err) { if (!err || err.name !== 'AbortError') this.app.fail(err); }
            return;
          }
          for (const file of list) files.download(file, file.name);
          toast.show(this.remark.say('field.file.saved'), { kind: 'ok' });
        }
        async clearSent() {
          const sent = this.rows.filter((r) => r.sentAt);
          if (!sent.length) return;
          if (!(await dialog.confirm(t('field.clear.confirm', { n: i18n.formatNumber(sent.length) }), { danger: true }))) return;
          this.rows = this.rows.filter((r) => !r.sentAt);
          await saveRows(this.form.id, this.rows);
          for (const r of sent) await dropPhotos(r.photos);
          await this.refresh();
          this.app.render();
        }
        async removeForm() {
          // What another tab has filled in is counted too, before anybody says yes to losing it.
          const unsent = new Set(this.rows.concat(await loadRows(this.form.id)).filter(waiting).map((r) => r.id)).size;
          const text = unsent ? t('field.form.delete.unsent', { n: i18n.formatNumber(unsent) }) : t('field.form.delete.confirm');
          if (!(await dialog.confirm(text, { danger: true }))) return;
          // The rows as they are kept now: those another tab has filled in since go too, with their photos (P-2090).
          const gone = this.rows.concat(this.draft || []); const empty = (/** @type {any} */ to) => (/** @type {any} */ was) => { gone.push(...[].concat(was || [])); return to; };
          await idb.changeSetting(rowsKey(this.form.id), [], empty([])); await idb.changeSetting(draftKey(this.form.id), null, empty(null)); const photos = Array.from(new Map(gone.flatMap((r) => r.photos || []).map((p) => [p.name, p])).values());
          keeperOf(this.form.id).seen([], true);
          await this.clearDraft();
          await dropPhotos(photos);
          await this.store.removeBundle(this.bundle.id);
          this.app.state.bundles = await this.store.listBundles();
          this.app.dequeue('form:' + this.bundle.form.id);
          this.form = null; this.bundle = null; this.rows = [];
          this.app.go('start');
        }

        // ---- screens ----
        title() {
          if (this.app.state.screen === 'fieldrow') return this.remark.say(this.edit && !this.edit.isNew ? 'field.row.edit' : 'field.row.new');
          return this.form ? this.form.title : t('field.title');
        }
        /** The card on the start page; only there when a form has arrived. */
        startCard() {
          const forms = this.forms();
          if (!forms.length) return null;
          return h('section', { class: 'dm-m-card' }, h('h2', { text: t('field.title') }),
            h('div', { class: 'dm-m-list' }, forms.map((b) => {
              const c = this.counts.get(b.form.id) || { all: 0, unsent: 0, blank: 0 }; const own = c.all - c.blank;
              const said = [c.blank ? t('field.form.blank', { n: i18n.formatNumber(c.blank) }) : '', own || !c.blank ? t('field.form.sub', { n: i18n.formatNumber(own), unsent: i18n.formatNumber(c.unsent) }) : ''].filter(Boolean).join(' · ');
              return this.app.item(icon('smartphone', 20), b.form.title, said + (this.begun.has(b.form.id) ? ' · ' + t('field.form.begun') : ''), () => this.open(b).catch((err) => this.app.fail(err)));
            })));
        }
        rowSummary(row) {
          if (this.site.active()) return this.site.summary(row) || t('field.row.empty');
          const parts = [];
          for (const f of this.form.fields) {
            const v = row.values[f.name];
            if (v === null || v === undefined || v === '') continue;
            const option = (f.options || []).find((o) => String(o.value) === String(v));
            parts.push(option ? option.label : f.type === 'boolean' ? t(v ? 'field.yes' : 'field.no') : String(v));
            if (parts.length === 2) break;
          }
          return parts.join(' · ') || t('field.row.empty');
        }
        rowSub(row) {
          const parts = row.createdAt ? [i18n.formatDateTime(row.createdAt)] : [];
          if (row.position) parts.push(t('field.row.position'));
          if (row.place) parts.push(row.place.name || '', row.place.storey);
          if (row.photos && row.photos.length) parts.push(t('field.row.photos', { n: row.photos.length }));
          if (row.warnings && row.warnings.length) parts.push(t('field.row.warnings'));
          parts.push(row.sentAt ? t('field.row.sent') : waiting(row) ? t(row.revision ? 'field.row.changed' : 'field.row.unsent') : t('field.row.prefilled'));
          return parts.filter(Boolean).join(' · ');
        }
        formScreen() {
          const form = this.form;
          if (!form) return [];
          const site = !!this.site.active();
          if (site && this.site.element) return this.site.screen();
          const unsent = this.rows.filter(waiting).length;
          const sent = this.rows.filter((r) => r.sentAt).length;
          // The answer comes seconds after the page is shown: the lines share one place, as high as the highest, so nothing moves under the finger (P-2100).
          const line = (/** @type {string} */ state, /** @type {any} */ attrs) => h('p', Object.assign(attrs, { 'data-field-offline': state, 'data-shown': String((this.offline || 'wait') === state), text: t('field.offline.' + state) }));
          const notice = this.keeps && this.offline !== 'local' ? h('div', { class: 'dm-one-place' }, line('wait', { class: 'dm-help' }), line('ready', { class: 'dm-m-status', 'data-state': 'connected' }), line('pending', { class: 'dm-m-queue' })) : null;
          const start = h('section', { class: 'dm-m-card' },
            form.instructions ? h('p', { text: form.instructions }) : null,
            notice,
            h('div', { class: 'dm-m-actions' },
              worked(this.draft) ? button({ label: t('field.draft.resume'), icon: 'pencil', variant: 'primary', title: this.remark.say('field.draft.hint'), onClick: () => this.resumeDraft() }) : null,
              site || this.remark.active() ? null : button({ label: t('field.row.add'), icon: 'plus', variant: worked(this.draft) ? 'default' : 'primary', onClick: () => { this.begin(null, () => this.newRow()).catch((err) => this.app.fail(err)); } })));
          const list = this.rows.length
            ? h('div', { class: 'dm-m-list' }, this.rows.map((r) => this.app.item(icon(r.sentAt ? 'circle-check' : 'file', 20), this.rowSummary(r), this.rowSub(r), () => { this.begin(r.id, () => this.openRow(r)).catch((err) => this.app.fail(err)); })))
            : h('p', { class: 'dm-help', text: this.remark.say('field.rows.none') });
          const send = h('section', { class: 'dm-m-card' },
            h('h2', { text: this.remark.say('field.rows.title', { n: i18n.formatNumber(this.rows.length) }) }), list,
            this.rows.length ? h('div', { class: 'dm-m-actions' },
              button({ label: t('field.send', { n: i18n.formatNumber(unsent) }), icon: 'upload', disabled: !unsent, title: this.remark.say('field.send.hint'), onClick: () => this.send().catch((err) => this.app.fail(err)) }),
              button({ label: t('field.share'), icon: 'share-2', title: this.remark.say('field.share.hint'), onClick: () => this.shareFile().catch((err) => this.app.fail(err)) }),
              button({ label: t('field.local'), icon: 'monitor', variant: 'ghost', title: this.remark.say('field.local.hint'), 'data-field-local': '', onClick: () => this.toLocalApp().catch((err) => this.app.fail(err)) }),
              sent ? button({ label: t('field.send.again'), icon: 'upload', variant: 'ghost', title: t('field.send.again.hint'), onClick: () => this.send({ all: true }).catch((err) => this.app.fail(err)) }) : null,
              sent ? button({ label: t('field.clear', { n: i18n.formatNumber(sent) }), icon: 'trash-2', variant: 'ghost', title: t('field.clear.hint'), onClick: () => this.clearSent().catch((err) => this.app.fail(err)) }) : null) : null);
          const more = h('section', { class: 'dm-m-card' },
            h('details', { class: 'dm-more' }, h('summary', { text: t('field.form.more') }),
              (form.leftToComputer || []).length ? h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-help', text: t('field.form.left') }), h('ul', null, form.leftToComputer.map((x) => h('li', { class: 'dm-help', text: x })))) : null,
              h('div', { class: 'dm-m-actions' }, button({ label: t('field.form.delete'), icon: 'trash-2', variant: 'danger', onClick: () => this.removeForm().catch((err) => this.app.fail(err)) }))));
          return [start, this.remark.card(), this.pointsCard(), this.site.card(), send, more].filter(Boolean);
        }
        inputFor(field, els) {
          const e = this.edit;
          const label = field.required ? `${field.label} *` : field.label;
          const help = field.description || null;
          let control;
          if (field.type === 'boolean' || (field.options && field.options.length)) {
            const options = field.type === 'boolean' && !(field.options && field.options.length)
              ? [{ value: 'true', label: t('field.yes') }, { value: 'false', label: t('field.no') }]
              : field.options.map((o) => ({ value: String(o.value), label: o.label }));
            control = /** @type {any} */ (h('dm-select', { label, help }));
            control.options = [{ value: '', label: t('field.choose') }].concat(options);
            const current = e.raw[field.name];
            control.value = current === null || current === undefined ? '' : String(current);
            control.addEventListener('change', () => { e.raw[field.name] = control.value; e.touched[field.name] = true; this.changed(); });
          } else {
            const kind = field.type === 'date' ? 'date' : field.type === 'datetime' ? 'datetime-local' : field.long ? 'textarea' : 'text';
            const attrs = { type: kind, label, help };
            if (field.long) attrs.rows = '3';
            if (field.type === 'integer') attrs.inputmode = 'numeric';
            if (field.type === 'number') attrs.inputmode = 'decimal';
            control = /** @type {any} */ (h('dm-input', attrs));
            control.value = e.raw[field.name];
            control.addEventListener('input', () => { e.raw[field.name] = control.value; this.changed(); });
            control.addEventListener('change', () => { e.touched[field.name] = true; this.showErrors(); });
          }
          control.setAttribute('data-field', field.name);
          els.inputs[field.name] = control;
          const error = h('p', { class: 'dm-field-error', role: 'alert', hidden: '' });
          els.errors[field.name] = error;
          return h('div', { class: 'dm-stack-xs' }, control, error);
        }
        positionText() {
          const e = this.edit;
          if (e.positionBusy) return t('field.position.busy');
          if (!e.position) return e.positionError || t(this.form.position === 'required' ? 'field.position.needed' : 'field.position.none');
          const text = t(this.fromPhoto() ? 'field.position.photo.value' : 'field.position.value', { lat: i18n.formatNumber(Number(e.position.lat.toFixed(5))), lon: i18n.formatNumber(Number(e.position.lon.toFixed(5))), m: i18n.formatNumber(Math.round(e.position.accuracy || 0)) });
          return [e.positionError, text, !this.placedPhoto() && !this.fromPhoto() && e.photos.some((p) => p.chosen) ? this.noPlaceText() : ''].filter(Boolean).join(' ');
        }
        /** A chosen photo whose file does not say where it was taken: whose place the row has then. */
        noPlaceText() {
          const p = this.edit.position;
          return t('field.position.photo.none') + (p ? ' ' + t(p.from === 'phone' ? 'field.position.photo.none.phone' : 'field.position.photo.none.row') : '');
        }
        showPosition() {
          const els = this.els;
          if (!els || !els.position || !this.edit) return;
          els.position.textContent = this.positionText();
          const photo = this.fromPhoto();
          els.positionGet.setAttribute('label', t(photo ? 'field.position.phone.use' : 'field.position.get'));
          els.positionPhoto.hidden = photo || !this.placedPhoto();
        }
        timeText() {
          const e = this.edit;
          const text = t(e.timeFrom ? 'field.time.photo.value' : 'field.time.value', { when: i18n.formatDateTime(e.createdAt) });
          return [text, !this.datedPhoto() && !e.timeFrom && e.photos.some((p) => p.chosen) ? this.noTimeText() : ''].filter(Boolean).join(' ');
        }
        /** A chosen photo whose file does not say when it was taken: whose time the row has then. */
        noTimeText() { return t('field.time.photo.none') + ' ' + t(this.edit.isNew || this.edit.noTime ? 'field.time.photo.none.phone' : 'field.time.photo.none.row'); }
        showTime() {
          const els = this.els;
          if (!els || !els.time || !this.edit) return;
          els.time.textContent = this.timeText();
          els.timePhone.hidden = !this.edit.timeFrom;
          els.timePhoto.hidden = !!this.edit.timeFrom || !this.datedPhoto();
        }
        /**
         * Every photo has its place from the start and its picture when it has been read: what stands below, Spara too, would else move
         * under the finger as the pictures come.
         */
        async showPhotos() {
          const e = this.edit; const els = this.els;
          if (!e || !els || !els.photos) return;
          if (!els.tiles) { this.clearUrls(); els.tiles = new Map(); }
          const fresh = e.photos.filter((p) => !els.tiles.has(p.name));
          for (const p of fresh) {
            els.tiles.set(p.name, h('div', { class: 'dm-m-photo' },
              button({ label: t('field.photo.remove'), icon: 'x', 'icon-only': true, size: 'sm', onClick: () => this.removePhoto(p.name).catch((err) => this.app.fail(err)) })));
          }
          replace(els.photos, e.photos.map((p) => els.tiles.get(p.name)));
          for (const b of els.photoButtons || []) b.disabled = e.photos.length >= (this.form.maxPhotos || 5);
          for (const p of fresh) {
            const bytes = await idb.loadBlob(photoKey(p.name));
            // The page was left or drawn anew meanwhile: that drawing reads its own.
            if (this.els !== els) return;
            const tile = els.tiles.get(p.name);
            if (!bytes) { tile.remove(); continue; }
            const url = URL.createObjectURL(new Blob([bytes], { type: p.type || 'image/jpeg' }));
            this.urls.push(url);
            tile.prepend(h('img', { src: url, alt: t('field.photo.alt') }));
          }
        }
        rowScreen() {
          const e = this.edit;
          if (!e) return this.formScreen();
          const form = this.form;
          const els = { inputs: {}, errors: {}, rules: h('div', { class: 'dm-stack-xs' }), acceptNote: h('p', { class: 'dm-m-queue', hidden: '', text: t('field.rules.accept') }) };
          this.els = els;
          const fieldsCard = h('section', { class: 'dm-m-card' }, form.fields.filter((f) => this.site.shows(f.name, e.raw)).map((f) => this.inputFor(f, els)), els.rules, els.acceptNote);
          // A photo in a model: the place on the storey first, then the photo, then the note.
          const placed = this.photo.active() ? this.photo : this.remark.active() ? this.remark : null;
          const sections = placed ? [placed.section(e)] : [fieldsCard];
          const head = this.pointHead(e) || this.site.head(e.raw);
          if (head) sections.unshift(head);
          if (form.position !== 'off') {
            els.position = h('p', { class: 'dm-help', 'data-position': '', text: this.positionText() });
            els.positionError = h('p', { class: 'dm-field-error', role: 'alert', hidden: '' });
            els.positionGet = button({ label: t('field.position.get'), icon: 'map-pin', title: t('field.position.hint'), 'data-field-place': 'phone', onClick: () => this.usePhonePlace() });
            els.positionPhoto = button({ label: t('field.position.photo.use'), icon: 'image', title: t('field.position.photo.use.hint'), 'data-field-place': 'photo', onClick: () => { this.edit.moved = true; this.edit.ownPlace = false; this.usePhotoPlace(); this.changed(); } });
            sections.push(h('section', { class: 'dm-m-card' }, h('h2', { text: t('field.position') }), els.position, els.positionError,
              h('div', { class: 'dm-m-actions' }, els.positionGet, els.positionPhoto)));
            this.showPosition();
          }
          if (form.photo !== 'off') {
            els.photos = h('div', { class: 'dm-m-photos' });
            els.photoError = h('p', { class: 'dm-field-error', role: 'alert', hidden: '' });
            els.photoButtons = [button({ label: t('field.photo.add'), icon: 'image', title: t('field.photo.hint'), 'data-field-photo': 'camera', onClick: () => this.pickPhotos(true) }),
              button({ label: t('field.photo.choose'), icon: 'images', title: t('field.photo.choose.hint'), 'data-field-photo': 'choose', onClick: () => this.pickPhotos(false) })];
            sections.push(h('section', { class: 'dm-m-card' }, h('h2', { text: t('field.photos') }), els.photos, els.photoError, h('div', { class: 'dm-m-actions' }, els.photoButtons)));
            this.showPhotos().catch((err) => D.log('field', 'photos', err));
          }
          if (form.photoTime && form.photo !== 'off') {
            els.time = h('p', { class: 'dm-help', 'data-time': '' });
            els.timePhone = button({ label: t('field.time.phone.use'), icon: 'history', title: t('field.time.phone.use.hint'), 'data-field-time': 'phone', onClick: () => { this.usePhoneTime(); this.changed(); } });
            els.timePhoto = button({ label: t('field.time.photo.use'), icon: 'image', title: t('field.time.photo.use.hint'), 'data-field-time': 'photo', onClick: () => { this.edit.moved = true; this.edit.ownTime = false; this.usePhotoTime(); this.changed(); } });
            sections.push(h('section', { class: 'dm-m-card' }, h('h2', { text: t('field.time') }), els.time, h('div', { class: 'dm-m-actions' }, els.timePhone, els.timePhoto)));
            this.showTime();
          }
          if (placed) sections.push(fieldsCard);
          sections.push(h('section', { class: 'dm-m-card' }, h('div', { class: 'dm-m-actions' },
            this.site.active() || this.remark.active() ? null : button({ label: t('field.save.next'), icon: 'plus', variant: 'primary', onClick: () => this.saveRow(true).catch((err) => this.app.fail(err)) }),
            button({ label: t('common.save'), icon: 'check', variant: this.site.active() || this.remark.active() ? 'primary' : 'default', onClick: () => this.saveRow(false).catch((err) => this.app.fail(err)) }),
            e.isNew ? button({ label: this.remark.say('field.row.discard'), icon: 'x', variant: 'ghost', onClick: () => this.discardRow().catch((err) => this.app.fail(err)) })
              : button({ label: this.remark.say('field.row.delete'), icon: 'trash-2', variant: 'danger', onClick: () => this.deleteRow().catch((err) => this.app.fail(err)) }))));
          setTimeout(() => this.showErrors(), 0);
          return sections;
        }
        /** Leaving a row keeps the draft; the form page offers to carry on. A row on its way to be kept, or being left, closes by itself: Back waits for it. */
        back() {
          if (this.app.state.screen === 'fieldrow' && (this.leaving || (this.edit && this.edit.saving))) { this.app.settle(window.scrollY); return; }
          this.els = null;
          this.photo.leave();
          this.remark.leave();
          if (this.app.state.screen === 'fieldrow') {
            const keep = this.edit;
            this.clearUrls();
            this.edit = null;
            const go = () => { this.leaving = false; this.app.go('field'); };
            this.leaving = !!keep;
            if (keep) this.saveDraftOf(keep).then(go, go); else go();
            return;
          }
          if (this.site.back()) return;
          this.form = null; this.bundle = null;
          this.refresh().then(() => this.app.go('start'), () => this.app.go('start'));
        }
        async saveDraftOf(e) { const was = this.edit; this.edit = e; await this.saveDraft(); this.edit = was; }
        destroy() { this.clearUrls(); if (this.engine) { this.engine.terminate(); this.engine = null; } }
      }

      return { Field, scalePhoto, prepareOffline, loadRows, saveRows, rowsKey, draftKey, photoKey, pointOfCode, KP_PREFIX };
    });
})();
