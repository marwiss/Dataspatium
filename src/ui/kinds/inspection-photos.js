// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Inspektionsfoton* (P-231) in Kontrollera's photo card: many photos chosen at once. Each is shown with its place in the model, or what
 * it lacks, and the element in the middle of it, which the person can turn down; an observation, a condition, a priority and a measure
 * are written beside it. They become local BCF issues, one a photo, each with a viewpoint where the photo was taken
 * (data/inspection-photos), or a table of findings that the inspection report and the maintenance plan are made of (docgen/findings).
 * The pictures kept are reduced and without EXIF; the photos themselves are left where they are.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/inspection-photos', ['ui/base', 'ui/basic', 'ui/overlays', 'data/datasets', 'data/exif', 'data/bcf-xml', 'data/photo-camera', 'data/magnetic', 'data/inspection-photos', 'data/model-plans', 'data/comments'], (base, basic, overlays, datasets, exif, bcfXml, camera, magnetic, inspection, modelPlans, comments) => {
    const { h, t, i18n, replace } = base;
    const MAX = 200;
    /** The long side of an issue's picture, in pixels. */
    const PICTURE = 1200;
    /** What a photo looks at is an element: no room, opening or grid, and the ground is a hit that is no element. */
    const UNSEEN = /^ifc(space|spatialzone|openingelement|openingstandardcase|virtualelement|annotation|grid|gridaxis)$/i;
    const GROUND = /^ifc(site|geographicelement|earthworks\w*)$/i;
    /** The priorities of a BCF file: the words Dataregium's projects use by default. */
    const BCF_PRIORITY = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Critical' };
    const num = (v, n = 1) => i18n.formatNumber(Number(v) || 0, { maximumFractionDigits: n });
    /** What of the model places a position: its site, its north and the projection of its map conversion. @param {any} ds */
    async function placed(ds) {
      const engine = (await datasets.ensureOpen(ds.id)).engine;
      const res = await engine.exec("select attribut from _entities where typ = 'IfcSite' limit 1").catch(() => []);
      return Object.assign({ site: res[0] && res[0].values.length ? camera.siteOf(String(res[0].values[0][0])) : null }, await modelPlans.northFor(ds));
    }
    /** The element in the middle of each photo that has a place, by the photo. @param {any} ds @param {Array<{photo: any, place: any}>} list @returns {Promise<Map<any, any>>} */
    async function elementsIn(ds, list) {
      const draw = await D.ensure(['draw'], () => D.require('viz/model-draw'));
      const meshes = await draw.meshesOf(ds.id); const engine = (await datasets.ensureOpen(ds.id)).engine;
      const rows = await engine.exec('select id, guid, typ, namn, vaning from data');
      const known = new Map((rows[0] ? rows[0].values : []).map((r) => [Number(r[0]), { id: Number(r[0]), guid: String(r[1] || ''), typ: String(r[2] || ''), name: String(r[3] || ''), storey: String(r[4] || '') }]));
      const skip = (id) => { const e = known.get(id); return !e || UNSEEN.test(e.typ); };
      const hits = await inspection.hitsOf(meshes, list.map((x) => x.place), skip, { point: (p) => draw.fromIfc(meshes.coordination, p), direction: (d) => draw.fromIfcDir(meshes.coordination, d) });
      return new Map(list.map((x, i) => { const e = known.get(Number(hits[i])); return [x.photo, e && !GROUND.test(e.typ) ? e : null]; }));
    }
    const elementText = (e) => [e.typ, e.name, e.storey].filter(Boolean).join(' · ');
    /** A photo read: its facts and its picture reduced, drawn anew so that nothing of the file's metadata goes along; what Safari writes of its own when it saves a picture is taken away too. @param {File} file */
    async function read(file) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let bitmap;
      try { bitmap = await createImageBitmap(new Blob([bytes], { type: file.type || 'image/jpeg' })); } catch (_e) { throw new Error(t('photo.err.image', { name: file.name })); }
      const { width, height } = bitmap; const k = Math.min(1, PICTURE / Math.max(width, height));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(width * k)); c.height = Math.max(1, Math.round(height * k));
      /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')).drawImage(bitmap, 0, 0, c.width, c.height);
      bitmap.close();
      const blob = /** @type {Blob} */ (await new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error(t('photo.err.image', { name: file.name })))), 'image/jpeg', 0.88)));
      return { name: file.name, exif: exif.parse(bytes) || {}, drone: inspection.droneOf(bytes), width, height, note: { title: '', condition: '', priority: '', action: '' }, element: /** @type {any} */ (null), keep: true, snapshot: { bytes: exif.strip(new Uint8Array(await blob.arrayBuffer())), type: 'image/jpeg' } };
    }
    /** The issues of the photos that have a place, as a BCF file. @param {any} ds @param {Array<{photo: any, place: any, magnetic?: any}>} list @returns {Promise<Blob>} */
    async function bcfOf(ds, list) {
      const meta = await datasets.get(ds.id);
      const author = bcfXml.authorOf(null, await comments.author());
      const now = new Date().toISOString();
      const items = list.map(({ photo, place, magnetic: north }) => {
        const p = camera.cameraOf(place);
        const taken = String(photo.exif.dateTimeOriginal || ''); const n = photo.note; const e = photo.keep ? photo.element : null;
        const said = [n.condition ? t('ai.check.badge.condition', { condition: t('ai.check.condition.' + n.condition) }) : '', n.action ? t('ai.check.action', { action: n.action }) : '', e ? t('inspection.element', { element: elementText(e) }) : ''].filter(Boolean);
        return { topic: { guid: bcfXml.newGuid(), title: (n.title || t('inspection.topic', { name: photo.name })).slice(0, 255), ...(n.priority ? { priority: BCF_PRIORITY[n.priority] } : {}), topic_type: 'Inspection', topic_status: 'Open', creation_date: now, creation_author: author,
          description: said.concat([t('photo.topic.photo', { name: photo.name, date: taken || '–' }), t('photo.topic.camera', { x: num(place.x, 2), y: num(place.y, 2), z: num(place.eye, 2), heading: num(place.heading), tilt: num(place.tilt), fov: num(place.fov) }), magnetic.wordsOf(north, num), t('inspection.accuracy')]).filter(Boolean).join('\n') },
        comments: [], header: bcfXml.headerOf(meta), viewpoints: [{ viewpoint: Object.assign({ guid: bcfXml.newGuid(), perspective_camera: p }, e && e.guid ? { components: { selection: [{ ifc_guid: e.guid }], coloring: [], visibility: { default_visibility: true, exceptions: [] } } } : {}), snapshot: photo.snapshot }] };
      });
      return bcfXml.write(items, { projectName: ds.name, author });
    }
    /** The photos as a table of findings of the model, those without a place too. @param {any} ds @param {any[]} photos @returns {Promise<any>} the dataset */
    async function tableOf(ds, photos) {
      await D.loadGroup('docgen');
      const { name } = await datasets.get(ds.id); const day = new Date().toISOString().slice(0, 10); const used = new Set();
      const found = photos.map((p) => {
        // Two cameras may give the same name to a photo each: the second gets a number.
        let file = p.name; for (let i = 2; used.has(file); i++) file = p.name.replace(/(\.[^.]*)?$/, (end) => ` (${i})${end}`);
        used.add(file);
        const e = p.keep ? p.element : null; const at = p.exif.lat || p.exif.lon ? p.exif : {}; const n = p.note;
        return { photoName: file, picture: p.snapshot, elementId: e ? e.id : null, elementGuid: e ? e.guid : null, elementClass: e ? e.typ : null, elementName: e ? e.name : null, storey: e ? e.storey : null, title: n.title || t('inspection.topic', { name: p.name }),
          description: null, condition: n.condition || null, priority: n.priority || null, action: n.action || null, date: (/^\d{4}-\d{2}-\d{2}/.exec(String(p.exif.dateTimeOriginal || '')) || [day])[0],
          lat: Number.isFinite(at.lat) ? at.lat : null, lon: Number.isFinite(at.lon) ? at.lon : null };
      });
      return D.require('docgen/findings').save({ name: t('ai.check.table.name', { name }), description: t('inspection.table.description', { name, date: day }), modelId: ds.id, tool: 'inspection', found,
        files: found.map((f) => ({ name: f.photoName, kind: 'original', type: f.picture.type, bytes: f.picture.bytes })) });
    }
    /** The dialog's body on its own, so that it can be tried without the dialog. @param {any} ctx @param {any} ds */
    function body(ctx, ds) {
      const s = { photos: /** @type {any[]} */ ([]), errors: /** @type {string[]} */ ([]), height: /** @type {'gps'|'takeoff'} */ ('gps'), ground: 0, magnetic: { by: /** @type {'model'|'own'|'none'} */ ('model'), own: 0 }, busy: '', only: false, model: /** @type {any} */ (null), saved: /** @type {any} */ (null), table: /** @type {any} */ (null), kept: new Set() };
      /** @type {Map<any, string>} the photos' pictures in the dialog */ const urls = new Map();
      const input = /** @type {HTMLInputElement} */ (h('input', { type: 'file', accept: 'image/jpeg', multiple: '', hidden: '', 'data-inspection-input': '' }));
      const el = h('div', { class: 'dm-stack', 'data-inspection': ds.id }); let gone = false;
      const list = () => s.photos.map((photo) => Object.assign({ photo }, inspection.placeOf(photo, s.model, { height: s.height, ground: s.ground, magnetic: s.magnetic })));
      const noted = (p) => Object.values(p.note).some(Boolean);
      /** How many photos have notes that are in no table and in no issue. */
      const unsaved = () => s.photos.filter((p) => noted(p) && !s.kept.has(p)).length;
      /** The photos that are taken along: all, or those the person has written something about. */
      const chosen = () => list().filter((x) => !s.only || noted(x.photo));
      /** The elements the photos look at, sought again when their places change. */
      async function aim() {
        const placed = list().filter((x) => x.place);
        s.photos.forEach((p) => { p.element = null; });
        if (!placed.length) return;
        try { for (const [photo, element] of await elementsIn(ds, placed)) photo.element = element; } catch (err) { D.log('inspection', 'elements', err); }
      }
      async function moved() { if (s.busy) return; s.saved = null; s.table = null; s.busy = 'aim'; draw(t('inspection.aiming')); await aim(); s.busy = ''; draw(); }
      /** @param {File[]} files */
      async function add(files) {
        if (s.busy) return;
        s.busy = 'read'; s.errors = []; s.saved = null; s.table = null;
        try {
          if (!s.model) s.model = await placed(ds);
          const room = MAX - s.photos.length;
          if (files.length > room) s.errors.push(t('inspection.many', { n: i18n.formatNumber(MAX) }));
          const taken = files.slice(0, room);
          for (let i = 0; i < taken.length && !gone; i++) { draw(t('inspection.reading', { i: i + 1, n: taken.length })); try { s.photos.push(await read(taken[i])); } catch (err) { s.errors.push(String((err && err.message) || err)); } }
          // A drone's height above the take-off is better than its altitude over the sea, when every photo has it.
          if (s.photos.length && s.photos.every((p) => p.drone.relative !== null)) s.height = 'takeoff';
          if (!gone) { draw(t('inspection.aiming')); await aim(); }
        } catch (err) { s.errors.push(String((err && err.message) || err)); } finally { s.busy = ''; draw(); }
      }
      async function make() {
        const ready = chosen().filter((x) => x.place);
        if (s.busy || !ready.length) return null;
        s.busy = 'make'; draw();
        try {
          const blob = await bcfOf(ds, ready);
          const name = t('inspection.dataset', { name: ds.name });
          const importer = await D.ensure(['cde'], () => D.require('io/importers/bcf'));
          s.saved = await importer.importFile(new File([blob], D.require('platform/files').safeName(name, 'bcfzip'), { type: 'application/zip' }), {}, name);
          ready.forEach((x) => s.kept.add(x.photo));
          const said = t('inspection.done', { n: ready.length, name: s.saved.name });
          ctx.shell.log(said, 'ok'); ctx.ui.toast.show(said, { kind: 'ok' });
          return s.saved;
        } catch (err) { s.errors = [String((err && err.message) || err)]; return null; } finally { s.busy = ''; draw(); }
      }
      /** The findings as a table, which the dialog leaves chosen in Kontrollera, where the report and the maintenance plan are made of it. */
      async function findings() {
        const photos = chosen().map((x) => x.photo);
        if (s.busy || !photos.length) return null;
        s.busy = 'table'; draw();
        try {
          s.table = await tableOf(ds, photos);
          photos.forEach((p) => s.kept.add(p));
          const said = t('ai.check.table.saved', { name: s.table.name });
          ctx.shell.log(said, 'ok'); ctx.ui.toast.show(said, { kind: 'ok' });
          return s.table;
        } catch (err) { s.errors = [String((err && err.message) || err)]; return null; } finally { s.busy = ''; draw(); }
      }
      const url = (p) => { let u = urls.get(p); if (!u) { u = URL.createObjectURL(new Blob([p.snapshot.bytes], { type: p.snapshot.type })); urls.set(p, u); } return u; };
      const levels = (which, codes) => [{ value: '', label: '–' }].concat(codes.map((c) => ({ value: c, label: t(`ai.check.${which}.${c}`) })));
      /** A photo with its place, its element and what the person writes about it. */
      function item(x) {
        const p = x.photo; const off = !!s.busy;
        const line = (key, label) => { const el = /** @type {any} */ (h('dm-input', { label, disabled: off ? '' : null, ['data-inspection-' + key]: '' })); el.value = p.note[key]; el.addEventListener('input', () => { p.note[key] = String(el.value || '').trim(); changed(p); }); return el; };
        const pick = (key, label, options) => basic.select(label, options, p.note[key], (v) => { p.note[key] = v; changed(p); }, { ['data-inspection-' + key]: '', disabled: off ? '' : null });
        // A photo without a height, as many phones' are, gets the one the person writes (K27).
        const high = x.why !== 'height' && p.z === undefined ? null : /** @type {any} */ (h('dm-input', { type: 'number', step: '0.1', label: t('inspection.own'), help: t('inspection.own.help'), disabled: off ? '' : null, 'data-inspection-own': '' }));
        if (high) { high.value = Number.isFinite(p.z) ? String(p.z) : ''; high.addEventListener('change', () => { const v = String(high.value || '').trim().replace(',', '.'); p.z = v !== '' && Number.isFinite(Number(v)) ? Number(v) : null; moved(); }); }
        return h('li', { class: 'dm-inspection-photo', 'data-inspection-photo': p.name, 'data-inspection-why': x.why },
          h('img', { src: url(p), alt: t('viz.pdf.alt', { name: p.name }), loading: 'lazy' }),
          h('div', { class: 'dm-stack-sm' }, h('strong', { class: 'dm-small', text: p.name }),
            h('span', { class: x.place ? 'dm-help dm-xs' : 'dm-warn dm-xs', text: x.place ? t('inspection.at', { m: num(Math.hypot(x.place.x, x.place.y), 0), z: num(x.place.eye), heading: num(x.place.heading, 0), tilt: num(x.place.tilt, 0) }) : t('inspection.why.' + x.why) }),
            x.magnetic ? h('span', { class: x.magnetic.by === 'none' || x.magnetic.outside ? 'dm-warn dm-xs' : 'dm-help dm-xs', 'data-inspection-magnetic': x.magnetic.by, text: magnetic.wordsOf(x.magnetic, num) }) : null, high,
            p.element ? h('label', { class: 'dm-check', 'data-tip': t('inspection.element.tip') }, h('input', { type: 'checkbox', checked: p.keep, disabled: off, 'data-inspection-element': p.element.guid, onchange: (ev) => { p.keep = !!ev.target.checked; changed(p); } }), h('span', { text: t('inspection.element', { element: elementText(p.element) }) })) : null,
            h('div', { class: 'dm-form-grid' }, line('title', t('inspection.observation')), line('action', t('inspection.action')), pick('condition', t('inspection.condition'), levels('condition', ['good', 'fair', 'poor', 'critical'])), pick('priority', t('inspection.priority'), levels('priority', ['low', 'medium', 'high', 'urgent'])))));
      }
      const foot = h('div', { class: 'dm-stack-sm' });
      /** @param {any} [photo] the one written about, whose notes nothing keeps now. What is written about a photo makes the results made before old; only the foot is drawn, so that the field keeps the focus. */
      function changed(photo) { if (photo) s.kept.delete(photo); s.saved = null; s.table = null; drawFoot(); }
      function drawFoot() {
        const now = chosen(); const ready = now.filter((x) => x.place).length; const off = !!s.busy;
        replace(foot, !s.photos.length ? null : [
          h('label', { class: 'dm-check' }, h('input', { type: 'checkbox', checked: s.only, disabled: off, 'data-inspection-only': '', onchange: (ev) => { s.only = !!ev.target.checked; changed(); } }), h('span', { text: t('inspection.only') })),
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('inspection.table', { n: now.length }), icon: 'table', variant: 'primary', title: t('inspection.table.tip'), disabled: !now.length || off || !!s.table, loading: s.busy === 'table', 'data-inspection-table': '', onClick: () => findings() }),
            basic.button({ label: t('inspection.make', { n: ready }), icon: 'message-square', title: t('inspection.make.tip'), disabled: !ready || off || !!s.saved, loading: s.busy === 'make', 'data-inspection-make': '', onClick: () => make() })),
          s.table ? h('p', { class: 'dm-help dm-small', 'data-inspection-tabled': '', text: t('inspection.table.saved', { name: s.table.name }) }) : null,
          s.saved ? h('p', { class: 'dm-help dm-small', 'data-inspection-saved': '', text: t('inspection.saved', { name: s.saved.name }) }) : null]);
      }
      function draw(doing = '') {
        if (gone) return;
        // While the photos are read or their elements sought, a new height or north would be left out.
        const off = s.busy ? '' : null;
        const got = s.model ? list() : [];
        const ground = /** @type {any} */ (h('dm-input', { type: 'number', step: '0.1', label: t('inspection.ground'), help: t('inspection.ground.help'), disabled: off, 'data-inspection-ground': '' }));
        ground.value = String(s.ground); ground.addEventListener('change', () => { s.ground = Number(String(ground.value).replace(',', '.')) || 0; moved(); });
        const compass = got.some((x) => x.photo.drone.yaw === null && magnetic.isMagnetic(x.photo.exif));
        const own = /** @type {any} */ (h('dm-input', { type: 'number', step: '0.1', label: t('inspection.magnetic.own'), help: t('inspection.magnetic.own.help'), disabled: off, 'data-inspection-declination': '' }));
        own.value = String(s.magnetic.own); own.addEventListener('change', () => { s.magnetic.own = Math.max(-180, Math.min(180, Number(String(own.value).replace(',', '.')) || 0)); moved(); });
        const north = ['model', 'own', 'none'].map((value) => ({ value, label: t('inspection.magnetic.' + value + '.option', { model: magnetic.MODEL.name, from: magnetic.MODEL.epoch, until: magnetic.MODEL.until }) }));
        drawFoot();
        replace(el, h('p', { class: 'dm-help', text: t('inspection.hint') }), input,
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('inspection.choose'), icon: 'images', title: t('inspection.choose.tip'), loading: s.busy === 'read', disabled: !!s.busy, onClick: () => input.click() }), doing ? h('span', { class: 'dm-help dm-small', role: 'status', text: doing }) : null),
          got.length ? h('div', { class: 'dm-form-grid' }, basic.select(t('inspection.height'), [{ value: 'gps', label: t('inspection.height.gps') }, { value: 'takeoff', label: t('inspection.height.takeoff') }], s.height, (v) => { s.height = /** @type {any} */ (v); moved(); }, { 'data-inspection-height': '', disabled: off }), s.height === 'takeoff' ? ground : null,
            compass ? basic.select(t('inspection.magnetic'), north, s.magnetic.by, (v) => { s.magnetic.by = /** @type {any} */ (v); moved(); }, { 'data-inspection-north': '', disabled: off }) : null, compass && s.magnetic.by === 'own' ? own : null) : null,
          got.length ? h('ul', { class: 'dm-inspection-list' }, got.map(item)) : null,
          s.errors.length ? h('p', { class: 'dm-error dm-small', role: 'alert', text: s.errors.slice(0, 5).join(' ') }) : null,
          foot);
      }
      input.addEventListener('change', () => { const files = Array.from(input.files || []); input.value = ''; if (files.length) add(files); });
      draw();
      return { el, state: s, add, make, findings, list, unsaved, destroy: () => { gone = true; urls.forEach((u) => URL.revokeObjectURL(u)); urls.clear(); } };
    }
    /** Whether the dialog may close: the person is asked when notes would be lost. @param {{unsaved: () => number}} b body's @returns {boolean|Promise<boolean>} */
    function leave(b) {
      const n = b.unsaved();
      return !n || overlays.dialog.confirm(t('inspection.leave', { n }), { title: t('inspection.leave.title'), okLabel: t('inspection.leave.ok'), danger: true });
    }
    /** @param {any} ctx @param {any} ds the model */
    async function open(ctx, ds) {
      const b = body(ctx, ds);
      // Esc and a press beside the dialog would throw away what is written, so it closes by its button.
      try { await overlays.dialog.open({ title: t('inspection.title'), size: 'lg', closable: false, body: b.el, actions: [{ label: t('common.close'), value: true, check: () => leave(b) }] }); } finally { b.destroy(); }
      const made = b.state.table || b.state.saved;
      if (made) ctx.store.set({ selectedId: made.id });
    }
    return { MAX, placed, read, elementsIn, bcfOf, tableOf, body, leave, open };
  });
})();
