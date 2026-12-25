// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Foto i modellen (PLAN 13, decision B-82): a photo taken in a building placed in its IFC model afterwards, in Kontrollera. The
 * person chooses the photo (a file, or a picture of an image collection), whose EXIF gives the field of view (data/photo-camera),
 * the time and the position; chooses the storey (suggested from the GPS altitude and the site's elevation, else the lowest); taps on
 * the storey's plan (the orthographic picture of its elements cut 1.2 m above the floor, as the AI's plan tool draws it, with the
 * rooms and their names) to set the place, and on the plan again or drags to set the direction; sets the tilt, the eye height
 * (1.6 m) and the field of view, and nudges them in small steps, or fits the camera with corners clicked in the photo and in the
 * model (P-222, ui/kinds/photo-fit). The model is drawn from that camera in the live 3D view beside the
 * photo, over it with a slider for how much of the model shows, or as a picture of its own. *Spara som ärende* makes a BCF 3.0
 * topic (data/bcf-xml) with a viewpoint with the camera and the photo as its snapshot, a viewpoint with the same camera and the
 * model's picture (in the form chosen), and the photo in full resolution as a document, all without EXIF, and imports it as a local
 * issue (io/importers/bcf); the file can also be downloaded. A local issue goes to a CDE through Dela as every dataset does; for a model
 * from a server, *Skapa ärende på servern* sends the topic with its views there directly (ui/share/photo-send), after the review.
 *
 * *Till telefonen* (PLAN 13, the phone's part) sends a field form for the model's photos to the phone through Enheter: light drawings
 * of the storeys (data/photo-plans: what is cut 1.2 m above each floor and the rooms, never the model), shown before they leave. The
 * phone places each photo on a storey (mobile/photo) and sends the rows back as field rows into the table *Foton i <modell>*, with the
 * photos as an image collection that keeps their originals; *Från telefonen* in the photo step, or the dialog when they arrive
 * (ui/field/receive), opens one of them here already placed (`openPlaced`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/photo-place', ['ui/base', 'data/datasets', 'data/kinds', 'data/dataset-files', 'data/exif', 'data/bcf-xml', 'data/photo-camera', 'data/magnetic', 'data/photo-plans', 'data/model-plans', 'viz/model-draw', 'data/comments', 'data/geo', 'ui/kinds/photo-fit', 'ui/kinds/photo-window'],
    (base, datasets, kinds, dsFiles, exif, bcfXml, camera, magnetic, plansMod, modelPlans, draw, comments, geo, photoFit, photoWindow) => {
      const { h, t, i18n, replace } = base;
      /** The forms of the comparison: side by side, on top of each other, or as pictures of their own. */
      const FORMS = ['side', 'overlay', 'separate'];
      /** The long side of the pictures of the model and of the photo's snapshot, in pixels (BCF allows 1500). */
      const PICTURE = 1200;
      /** The radius of the camera's cone on the plan, in metres. */
      const CONE = 3;
      /** The farthest from the storey a photo's GPS position is taken for its place, and how far wrong a phone's is where the file does not say (m). */
      const NEAR = 500; const GPS_ERROR = 5;
      /** How long the plan rests before the part shown is drawn anew, sharp (ms). */
      const REST = 300;
      const NS = 'http://www.w3.org/2000/svg';
      const svg = (tag, attrs = {}) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); return el; };
      const message = (err) => String((err && err.message) || err);
      const num = (v, n = 2) => i18n.formatNumber(Number(v) || 0, { maximumFractionDigits: n });

      /** The size of a picture with the photo's aspect, its long side PICTURE. */
      const sizeOf = (aspect) => (aspect >= 1 ? [PICTURE, Math.max(1, Math.round(PICTURE / aspect))] : [Math.max(1, Math.round(PICTURE * aspect)), PICTURE]);
      function canvasOf(w, hgt) { const c = document.createElement('canvas'); c.width = w; c.height = hgt; return c; }
      const bytesOfCanvas = (c, type = 'image/jpeg', quality = 0.9) => new Promise((resolve, reject) => c.toBlob((b) => (b ? b.arrayBuffer().then((a) => resolve(new Uint8Array(a)), reject) : reject(new Error(t('model.err.webgl')))), type, quality));
      /** A data URL as a Blob, without fetch (which file:// does not allow on every browser). */
      function blobOfUrl(url) {
        const m = /^data:([^;,]+)?(;base64)?,(.*)$/.exec(String(url));
        if (!m) throw new Error('not a data URL');
        const raw = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
        return new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))], { type: m[1] || 'image/png' });
      }

      /**
       * The card in Kontrollera's model page: what the placement does and its buttons.
       * @param {any} ctx @param {() => void} onOpen @param {() => void} [onPhone] Till telefonen
       * @param {() => void} [onMany] Inspektionsfoton (ui/kinds/inspection-photos)
       */
      function card(ctx, onOpen, onPhone, onMany) {
        return h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'photo' },
          h('h3', { text: t('photo.title') }),
          h('p', { class: 'dm-help', text: t('photo.card.help') }),
          h('div', { class: 'dm-row-wrap' }, ctx.ui.button({ label: t('photo.open'), icon: 'image', size: 'sm', title: t('photo.open.hint'), 'data-photo-open': '', onClick: onOpen }),
            onPhone ? ctx.ui.button({ label: t('photo.phone'), icon: 'smartphone', size: 'sm', variant: 'ghost', title: t('photo.phone.hint'), 'data-photo-phone': '', onClick: onPhone }) : null,
            onMany ? ctx.ui.button({ label: t('inspection.title'), icon: 'images', size: 'sm', variant: 'ghost', title: t('inspection.tip'), 'data-photo-many': '', onClick: onMany }) : null));
      }

      // ---- the model: storeys, site, room names and rooms (data/model-plans) ------------------------------------------
      const { modelOf, roomsOfModel, plansFor, northFor } = modelPlans;
      /** The tables that photos of this model come back into from the phone (their form's `photoModel`). */
      async function phoneTables(modelId) {
        return (await datasets.list()).filter((d) => d.field && d.field.form && d.field.form.photoModel && d.field.form.photoModel.id === modelId);
      }

      /**
       * Till telefonen: the form for the model's photos with the drawings of its storeys, shown before it leaves, then handed to
       * Enheter in Dela as Insamling i fält hands its forms. The table the rows come back into is made the first time.
       * @param {any} ctx @param {any} ds the model @returns {Promise<any|null>} the package, or null when cancelled
       */
      async function sendToPhone(ctx, ds) {
        const { ui, store, shell } = ctx;
        const collect = await D.ensure(['field'], () => D.require('data/field-collect'));
        const fieldForm = D.require('data/field-form');
        ui.toast.show(t('photo.phone.drawing'), { kind: 'info' });
        const plans = await plansFor(ds);
        const sum = plansMod.summaryOf(plans);
        const body = h('div', { class: 'dm-stack', 'data-photo-phone-review': '' },
          h('p', { text: t('photo.phone.review.text', { name: ds.name }) }),
          h('ul', null,
            h('li', { text: t('photo.phone.review.storeys', { n: i18n.formatNumber(sum.storeys), names: plans.storeys.map((s) => s.name).join(', ') }) }),
            h('li', { text: t('photo.phone.review.walls', { n: i18n.formatNumber(sum.segments) }) }),
            h('li', { text: t('photo.phone.review.rooms', { n: i18n.formatNumber(sum.rooms) }) })),
          sum.names.length ? h('p', { class: 'dm-help', text: t('photo.phone.review.names', { names: sum.names.slice(0, 30).join(', ') + (sum.names.length > 30 ? ' …' : '') }) }) : null,
          h('p', { class: 'dm-help', text: t('photo.phone.review.back') }));
        const ok = await ui.dialog.open({ title: t('photo.phone.review.title'), help: 'cad-bim#foto-i-modellen', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('field.review.go'), variant: 'primary', value: true, primary: true }] });
        if (ok !== true) return null;
        let table = (await phoneTables(ds.id))[0] || null;
        if (!table) table = await collect.createEmpty(t('photo.phone.table', { name: ds.name }), 'anteckning', { source: { kind: 'field', format: 'photo', modelId: ds.id } });
        const stored = await collect.formFor(table.id);
        const form = Object.assign(stored, {
          title: t('photo.phone.form', { name: ds.name }), instructions: stored.instructions || t('photo.phone.instructions'),
          photo: 'required', maxPhotos: 1, photoMaxSide: 0, position: 'off', photoModel: { id: ds.id, name: ds.name },
          fields: stored.fields.map((f) => Object.assign({}, f, f.name === 'anteckning' ? { include: true, long: true, label: f.label === f.name ? t('photo.note') : f.label } : {})),
        });
        await collect.save(table.id, form);
        const compiled = Object.assign(await collect.compile(table.id, form), { plans });
        const pack = await fieldForm.packForm(compiled);
        store.set({ devicesPending: { name: pack.name, label: compiled.title, blob: pack.blob, kind: 'field-form' } });
        shell.log(t('photo.phone.sent', { name: compiled.title }), 'ok');
        store.set({ delaTab: 'devices' });
        shell.activate('dela');
        return { pack, form: compiled, tableId: table.id };
      }

      /**
       * The placement view of a model.
       * @param {any} ctx shell context @param {any} ds the model dataset
       * @param {{onClose?: () => void, inspect?: (el: HTMLElement) => void}} [options]
       */
      function create(ctx, ds, options = {}) {
        const { ui, store, shell } = ctx;
        const s = {
          photo: /** @type {any} */ (null), collection: '', storeys: /** @type {any[]} */ ([]), storey: -1, plan: /** @type {any} */ (null), rooms: /** @type {any[]} */ ([]), allRooms: /** @type {any[]|null} */ (null),
          /** The part of the plan shown (ui/kinds/photo-window), null for all of it. */ win: /** @type {any} */ (null), eyeCut: false, /** The part of the plan drawn anew, sharp ({url, centre, metresHigh}). */ sharp: /** @type {any} */ (null), /** What the photo's GPS position gave: used, or how far away it lies. */ gps: /** @type {any} */ (null),
          cam: /** @type {any} */ ({ x: 0, y: 0, floor: 0, eye: camera.EYE, heading: 0, tilt: 0, fov: 50, aspect: 4 / 3 }), placed: false, tool: 'place', form: 'side', opacity: 50,
          title: '', note: '', busy: '', snapped: false, error: '', saved: /** @type {any} */ (null), from: { storey: '', place: '', heading: '', fov: '' }, compass: /** @type {any} */ (null), site: /** @type {any} */ (null), names: new Map(), meshes: /** @type {any} */ (null),
        };
        let hd = null; let alive = true; let token = 0; let dragging = false; let resting = 0; let drawnFor = /** @type {any} */ (null); /** *Passa in med punkter* for the photo drawn. @type {any} */ let fit = null;
        const refs = /** @type {Record<string, any>} */ ({});
        const el = h('div', { class: 'dm-stack', 'data-photo-place': '' });

        // ---- the model: storeys, site, room names and rooms -------------------------------------------------------
        async function loadModel() {
          if (s.storeys.length) return;
          const m = await modelOf(ds);
          s.meshes = m.meshes; s.storeys = m.storeys; s.site = m.site; s.names = m.names;
          const n = await northFor(ds);
          s.north = n.north; s.project = n.project;
        }
        /** The rooms of the model, read once. */
        const roomsOf = () => roomsOfModel(ds, s.names);
        /** The storey's plan, or with `win` the part of it that the window shows, drawn as large: its elements from above with north up, cut 1.2 m above the floor, and where the picture lies. */
        async function planOf(st, plan = /** @type {any} */ (null), win = /** @type {any} */ (null)) {
          const part = plan ? photoWindow.of(plan, win) : null; const centre = part ? part.centre : [(st.box.min[0] + st.box.max[0]) / 2, (st.box.min[1] + st.box.max[1]) / 2];
          const wide = Math.max(1, st.box.max[0] - st.box.min[0]); const high = Math.max(1, st.box.max[1] - st.box.min[1]);
          const width = 900; const height = part ? part.height : Math.round(Math.max(360, Math.min(900, width * high / wide)));
          // Straight down from above the storey (a hair to the south, so that north stays up), framing it with a margin.
          // A part has an edge to spare: the camera leans a thousandth to keep north up, which moves the picture some centimetres.
          const metres = part ? part.metresHigh * 1.05 + 0.1 : Math.max(high, wide * height / width) * 1.12;
          const viewpoint = { orthogonal_camera: { camera_view_point: { x: centre[0], y: centre[1], z: st.box.max[2] + 20 }, camera_direction: { x: 0, y: 0.001, z: -1 }, camera_up_vector: { x: 0, y: 1, z: 0 }, view_to_world_scale: metres, aspect_ratio: width / height } };
          const got = await draw.picture(ds.id, { visible: st.ids, section: [{ location: [centre[0], centre[1], st.floor + 1.2], direction: [0, 0, 1] }], viewpoint }, { width, height, type: 'image/png' });
          const c = draw.toIfc(s.meshes.coordination, got.view.target);
          return { url: got.url, width: got.width, height: got.height, centre: [c[0], c[1]], metresHigh: Number(got.view.height) || high };
        }

        // ---- the photo -----------------------------------------------------------------------------------------
        /** The images datasets of the workspace, for the choice of a picture. */
        const collections = () => store.get().datasets.filter((d) => kinds.of(d) === kinds.PROFILES.images);
        /**
         * Use a photo: a file, or a picture of an image collection ({datasetId, name}; its original when the collection keeps one, as
         * one from the phone does, else its preview, with the row's position and time when the preview has lost its EXIF). The storey,
         * the place and the direction are suggested from it.
         * @param {File|Blob|{datasetId: string, name: string}} input
         */
        async function usePhoto(input) {
          s.error = '';
          let bytes; let type; let name; let row = null;
          if (input instanceof Blob) { bytes = new Uint8Array(await input.arrayBuffer()); type = input.type || 'image/jpeg'; name = /** @type {any} */ (input).name || 'foto.jpg'; }
          else {
            const f = (await dsFiles.read(input.datasetId, input.name, 'original').catch(() => null)) || await dsFiles.read(input.datasetId, input.name, 'preview');
            if (!f) throw new Error(t('photo.err.image', { name: input.name }));
            bytes = f.bytes; type = f.type; name = input.name;
            const engine = (await datasets.ensureOpen(input.datasetId)).engine;
            const r = await engine.exec('select lat, lon, altitud, datum from data where fil = ? limit 1', [name]).catch(() => []);
            row = r[0] && r[0].values[0] ? { lat: r[0].values[0][0], lon: r[0].values[0][1], altitude: r[0].values[0][2], dateTimeOriginal: r[0].values[0][3] } : null;
          }
          let bitmap;
          try { bitmap = await createImageBitmap(new Blob([bytes], { type })); } catch (_e) { throw new Error(t('photo.err.image', { name })); }
          const ex = Object.assign({}, (bytes[0] === 0xFF && bytes[1] === 0xD8 ? exif.parse(bytes) : null) || {});
          if (row) for (const k of Object.keys(row)) if ((ex[k] === null || ex[k] === undefined) && row[k] !== null && row[k] !== undefined) ex[k] = row[k];
          if (s.photo) { URL.revokeObjectURL(s.photo.url); try { s.photo.bitmap.close(); } catch (_e) { /* closed */ } }
          const lens = camera.fovOf(ex, bitmap.width, bitmap.height);
          s.photo = { name, bytes, type, bitmap, width: bitmap.width, height: bitmap.height, exif: ex, lens, url: URL.createObjectURL(new Blob([bytes], { type })), from: row ? 'dataset' : 'file' };
          s.title = t('photo.topic.title', { name });
          s.saved = null; s.sent = null; s.unsent = null; s.placed = false; s.tool = 'place';
          s.cam = Object.assign({}, s.cam, { fov: lens.fov, aspect: bitmap.width / bitmap.height, tilt: 0, roll: 0 });
          s.from.heading = ''; s.from.fov = ''; s.gps = null; s.win = null;
          await loadModel();
          // EXIF's direction is a bearing from north; the model's north turns it (IfcMapConversion or TrueNorth, else +Y).
          const told = magnetic.trueBearing(ex); s.compass = told.magnetic; s.cam.heading = 0;
          if (told.bearing !== null) { s.cam.heading = camera.headingFromBearing(told.bearing, s.north); s.from.heading = 'exif'; }
          const pick = camera.storeyFor(s.storeys.map((st) => ({ elevation: st.floor })), ex, s.site);
          s.from.storey = pick.from;
          drawAll();
          await setStorey(pick.index, { gps: true });
          return s.photo;
        }

        // ---- the storey, the place and the direction -----------------------------------------------------------
        /** Choose a storey: its plan is drawn; with `gps` the place is suggested from the photo's position when it lies on the plan. */
        async function setStorey(index, opts = {}) {
          if (!s.storeys.length) return;
          s.storey = Math.max(0, Math.min(s.storeys.length - 1, Number(index) || 0));
          const st = s.storeys[s.storey];
          s.cam.floor = st.floor; s.plan = null; s.sharp = null; drawnFor = null; s.error = ''; if (s.from.place === 'solved') s.from.place = 'hand'; // another floor under it is another height
          drawPlan();
          const mine = ++token;
          try {
            const plan = await planOf(st);
            if (!alive || mine !== token) return;
            if (!s.allRooms) s.allRooms = await roomsOf();
            s.plan = plan;
            s.rooms = camera.roomsOn(s.allRooms, st.floor);
            // A camera the person has put somewhere is never moved, nor one the GPS position gave when another storey is chosen.
            if (!s.placed && (opts.gps || s.from.place !== 'gps')) {
              const ll = opts.gps && s.photo ? [s.photo.exif.lat, s.photo.exif.lon] : [null]; const p = ll.every((v) => v !== null && v !== undefined && v !== '') ? camera.pointOf(s.site, Number(ll[0]), Number(ll[1]), s.north, s.project) : null;
              const on = p && p[0] >= st.box.min[0] && p[0] <= st.box.max[0] && p[1] >= st.box.min[1] && p[1] <= st.box.max[1];
              const away = p ? outsideOf(st, p[0], p[1]) : 0; const mapped = !!s.north && s.north.from === 'map' && !!s.project;
              // Outside the building only where the model lies on the map: its site's reference point alone is too rough for that.
              const by = !!p && (on || (mapped && away <= NEAR)); const told = s.photo && s.photo.exif.accuracy;
              s.gps = p ? { used: by, away, mapped, error: told || GPS_ERROR, told: !!told } : null;
              const at = by ? p : [(st.box.min[0] + st.box.max[0]) / 2, (st.box.min[1] + st.box.max[1]) / 2];
              s.cam.x = at[0]; s.cam.y = at[1]; s.from.place = by ? 'gps' : '';
              if (by && !s.from.heading) guessHeading();
            }
          } catch (err) { s.error = message(err); shell.log(s.error, 'error'); }
          if (!alive || mine !== token) return;
          drawPlan(); if (s.placed || s.from.place === 'gps') reach(); drawSave(); update();
        }
        /**
         * A camera outside the building whose photo says no direction is turned towards the building's middle, and said to be guessed (P-2113). Inside
         * the building any way is as likely, and nothing is guessed.
         */
        function guessHeading() {
          const st = s.storeys[s.storey]; if (!st || !outsideOf(st, s.cam.x, s.cam.y)) { s.from.heading = ''; return; }
          s.cam.heading = camera.headingOf((st.box.min[0] + st.box.max[0]) / 2 - s.cam.x, (st.box.min[1] + st.box.max[1]) / 2 - s.cam.y); s.from.heading = 'guess';
        }
        /** Put the camera at a point of the model (the person's tap on the plan); the next tap sets the direction. */
        function placeAt(x, y) { s.cam.x = x; s.cam.y = y; s.placed = true; s.from.place = 'plan'; if (s.from.heading === 'guess') guessHeading(); s.tool = 'aim'; drawTools(); update(); }
        /** Turn the camera towards a point of the plan. */
        function aimAt(x, y) { if (x === s.cam.x && y === s.cam.y) return; s.cam.heading = camera.headingOf(x - s.cam.x, y - s.cam.y); s.from.heading = 'plan'; update(); }
        /**
         * A photo placed on the phone (a row of a table its form fills, mobile/photo): its photo from the table's image collection,
         * its storey, place, direction, tilt and field of view, and its note.
         * @param {{tableId: string, rowId: string}} entry
         */
        async function openPlaced(entry) {
          const handle = await datasets.ensureOpen(entry.tableId);
          const r = await handle.engine.exec('select foto, vaning, x_m, y_m, riktning, lutning, synfalt, anteckning, riktning_fran from data where falt_id = ? limit 1', [entry.rowId]);
          const row = r[0] && r[0].values[0];
          const imagesId = handle.meta.field && handle.meta.field.imagesId;
          if (!row || !row[0] || !imagesId) throw new Error(t('photo.err.placed'));
          await usePhoto({ datasetId: imagesId, name: String(row[0]).split('; ')[0] });
          const index = s.storeys.findIndex((st) => st.name === String(row[1]));
          if (index >= 0 && index !== s.storey) await setStorey(index);
          if (Number.isFinite(Number(row[2])) && Number.isFinite(Number(row[3])) && row[2] !== null && row[3] !== null) placeAt(Number(row[2]), Number(row[3]));
          s.from.place = 'phone';
          const patch = {};
          if (row[4] !== null) patch.heading = row[4];
          if (row[5] !== null) patch.tilt = row[5];
          if (row[6] !== null) patch.fov = row[6];
          set(patch);
          if (row[4] !== null) s.from.heading = row[8] === 'compass' ? 'compass' : 'phone';
          if (row[6] !== null) s.from.fov = 'phone';
          s.note = row[7] ? String(row[7]) : '';
          s.placedFrom = entry;
          reach(); drawSave(); update();
          return s.photo;
        }
        /**
         * A photo whose camera was solved from marked points (ui/bearbeta/photo-model): the picture, the storey, and the camera in the
         * model's coordinates, z in place of the eye height, with its roll.
         * @param {{imagesId: string, name: string, storey?: string, camera: {x: number, y: number, z: number, heading: number, tilt: number, roll: number, fov: number}}} entry
         */
        async function openSolved(entry) {
          await usePhoto({ datasetId: entry.imagesId, name: entry.name });
          const index = s.storeys.findIndex((st) => st.name === entry.storey);
          if (index >= 0 && index !== s.storey) await setStorey(index);
          const c = entry.camera;
          Object.assign(s.cam, { x: c.x, y: c.y, eye: c.z - (Number(s.cam.floor) || 0), heading: c.heading, tilt: c.tilt, roll: c.roll, fov: c.fov });
          s.placed = true; s.from.place = s.from.heading = s.from.fov = 'solved';
          drawAll(); reach();
          return s.photo;
        }
        /** The photos placed on the phone for this model, newest first. @returns {Promise<Array<{tableId: string, rowId: string, label: string}>>} */
        async function placedList() {
          const out = [];
          for (const d of await phoneTables(ds.id)) {
            const handle = await datasets.ensureOpen(d.id);
            const r = await handle.engine.exec('select falt_id, foto, vaning, anteckning, insamlad from data where foto is not null and x_m is not null order by insamlad desc limit 200').catch(() => []);
            for (const v of (r[0] ? r[0].values : [])) out.push({ tableId: d.id, rowId: String(v[0]), label: [v[3] || String(v[1]).split('; ')[0], v[2], v[4] ? i18n.formatDateTime(String(v[4])) : ''].filter(Boolean).join(' · ') });
          }
          return out;
        }
        /** A value the person has changed no longer comes from where it did: the inspector says so (G512). @param {string} what */
        function byHand(what) {
          if (what === 'heading' || what === 'fov') s.from[what] = 'hand';
          else if (['x', 'y', 'forward', 'side'].includes(what) || (what === 'eye' && s.from.place === 'solved')) s.from.place = 'hand';
        }
        /** Change some of the camera's values (heading, tilt, eye, fov, x, y). */
        function set(patch) {
          const L = camera.LIMITS;
          for (const [k, v] of Object.entries(patch || {})) {
            const n = Number(v);
            if (!Number.isFinite(n)) continue;
            if (k === 'heading') s.cam.heading = ((n % 360) + 360) % 360;
            else if (k === 'tilt') s.cam.tilt = Math.max(-L.tilt, Math.min(L.tilt, n));
            else if (k === 'fov') s.cam.fov = Math.max(L.fovMin, Math.min(L.fovMax, n));
            else if (k === 'eye') { s.cam.eye = Math.max(L.eyeMin, Math.min(L.eyeMax, n)); s.eyeCut = s.cam.eye !== n; }
            else if (k === 'x' || k === 'y') s.cam[k] = n;
            byHand(k);
          }
          update();
        }
        function nudge(what, sign) { s.cam = camera.nudged(s.cam, what, sign); byHand(what); if (what === 'forward' || what === 'side') { s.placed = true; reach(); } update(); }
        /** The BCF camera of the placement now. */
        const cameraNow = () => camera.cameraOf(s.cam);
        /** The room the camera stands in, or null. */
        const roomNow = () => camera.roomAt(s.rooms, s.cam.x, s.cam.y);

        // ---- drawing ---------------------------------------------------------------------------------------------
        function drawAll() {
          if (!alive) return;
          const head = h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('image', 20), t('photo.view.title', { name: ds.name })),
            h('div', { class: 'dm-toolbar' }, ui.button({ label: t('photo.back'), icon: 'chevron-left', title: t('photo.back.hint'), 'data-photo-back': '', onClick: () => { if (options.onClose) options.onClose(); } })));
          refs.photo = h('div', { class: 'dm-stack-sm' });
          refs.plan = h('div', { class: 'dm-stack-sm' });
          refs.controls = h('div', { class: 'dm-stack-sm' });
          refs.compare = h('div', { class: 'dm-stack-sm' });
          refs.save = h('div', { class: 'dm-stack-sm' });
          const section = (key, body) => h('section', { class: 'dm-card dm-stack-sm', 'data-photo-step': key }, h('h3', { text: t('photo.step.' + key) }), body);
          replace(el, head, h('p', { class: 'dm-help', text: t('photo.help') }),
            section('photo', refs.photo),
            h('div', { class: 'dm-photo-place' }, section('plan', refs.plan), section('camera', refs.controls)),
            section('compare', refs.compare), section('save', refs.save));
          drawPhoto(); drawPlan(); drawControls(); drawCompare(); drawSave(); update();
        }
        function drawPhoto() {
          const sources = collections();
          const pickFile = ui.button({ label: t('photo.pick'), icon: 'folder-open', size: 'sm', title: t('photo.pick.hint'), 'data-photo-pick': '', onClick: async () => {
            const chosen = await ctx.services.files.pick({ accept: 'image/*' });
            if (chosen[0]) usePhoto(chosen[0]).catch(fail);
          } });
          const parts = [h('div', { class: 'dm-row-wrap' }, pickFile)];
          if (sources.length) {
            const which = /** @type {any} */ (h('dm-select', { label: t('photo.collection'), 'data-photo-collection': '' }));
            which.options = sources.map((d) => ({ value: d.id, label: d.name }));
            // The collection chosen stays chosen when the view draws again (it did go back to the first one, and its pictures with it).
            if (s.collection && sources.some((d) => d.id === s.collection)) which.value = s.collection;
            const picture = /** @type {any} */ (h('dm-select', { label: t('photo.picture'), 'data-photo-picture': '' }));
            // The last collection asked for wins: a list read for the one chosen before may come back after it (LD-134).
            let asked = 0;
            const fill = async () => {
              const mine = ++asked;
              const list = await dsFiles.list(which.value, 'preview').catch(() => []);
              if (mine !== asked) return;
              picture.options = [{ value: '', label: t('photo.picture.choose') }].concat(list.map((f) => ({ value: f.name, label: f.name })));
              // The picture chosen is still the one the list says, when the view draws again.
              const now = s.photo && s.photo.from === 'dataset' && list.some((f) => f.name === s.photo.name) ? s.photo.name : '';
              picture.value = now;
            };
            // Chosen on a list the view has since drawn anew (the model was still being read): the choice is kept and the new
            // lists drawn with it, so it is never lost.
            which.addEventListener('change', () => { s.collection = which.value; if (which.isConnected) fill(); else drawPhoto(); });
            picture.addEventListener('change', () => { if (picture.value) usePhoto({ datasetId: which.value, name: picture.value }).catch(fail); });
            fill();
            parts.push(h('div', { class: 'dm-form-grid' }, which, picture));
          }
          // The photos placed on the phone, once they are there.
          const phoneBox = h('div', { class: 'dm-form-grid', 'data-photo-phone-list': '' });
          parts.push(phoneBox);
          placedList().then((list) => {
            if (!list.length || !phoneBox.isConnected) return;
            const placed = /** @type {any} */ (h('dm-select', { label: t('photo.phone.list'), 'data-photo-placed': '' }));
            placed.options = [{ value: '', label: t('photo.picture.choose') }].concat(list.map((x, i) => ({ value: String(i), label: x.label })));
            placed.value = '';
            placed.addEventListener('change', () => { const x = list[Number(placed.value)]; if (placed.value !== '' && x) openPlaced(x).catch(fail); });
            replace(phoneBox, placed);
          }).catch((err) => D.log('photo-place', 'placed', err));
          const p = s.photo;
          if (p) {
            const lens = t('photo.lens.' + p.lens.from, { f35: num(p.lens.f35, 1), fov: num(p.lens.fov, 1) });
            const when = p.exif.dateTimeOriginal ? t('photo.taken', { date: String(p.exif.dateTimeOriginal) }) : t('photo.taken.none');
            parts.push(h('p', { class: 'dm-small', 'data-photo-chosen': p.name, 'data-photo-lens': p.lens.from, text: [p.name, `${p.width} × ${p.height}`, lens, when].join(' · ') }));
          } else parts.push(h('p', { class: 'dm-help dm-small', text: t('photo.none') }));
          if (s.error && !s.plan) parts.push(h('p', { class: 'dm-error dm-small', 'data-photo-error': '', text: s.error }));
          replace(refs.photo, ...parts);
        }
        function drawPlan() {
          if (!refs.plan) return;
          if (!s.photo) { replace(refs.plan, h('p', { class: 'dm-help dm-small', text: t('photo.plan.first') })); return; }
          const storeySel = /** @type {any} */ (h('dm-select', { label: t('photo.storey'), 'data-photo-storey': '' }));
          storeySel.options = s.storeys.map((st, i) => ({ value: String(i), label: st.name }));
          storeySel.value = String(s.storey);
          storeySel.addEventListener('change', () => setStorey(Number(storeySel.value)));
          const hint = s.from.storey === 'gps' ? t('photo.storey.gps') : t('photo.storey.lowest');
          refs.tools = h('div', { class: 'dm-row-wrap' });
          refs.room = h('p', { class: 'dm-small', 'data-photo-room': '' }); refs.gps = h('p', { class: 'dm-help dm-small', 'data-photo-gps': '', hidden: true }); refs.guess = h('p', { class: 'dm-help dm-small', 'data-photo-heading-guess': '', hidden: true, text: t('photo.heading.guess') });
          let body;
          if (!s.plan) body = s.error ? h('p', { class: 'dm-error dm-small', 'data-photo-error': '', text: s.error }) : h('dm-progress', { indeterminate: true, label: t('photo.plan.drawing') });
          else {
            const fig = h('div', { class: 'dm-photo-plan', tabindex: '0', role: 'application', 'aria-label': t('photo.plan.aria'), title: t('photo.plan.hint'), 'data-photo-plan': '', style: { aspectRatio: `${s.plan.width} / ${s.plan.height}` } }, refs.planImg = h('img', { src: s.plan.url, alt: '' }), refs.planSharp = h('img', { alt: '', hidden: true, 'data-photo-sharp': '' })); refs.fig = fig;
            const layer = svg('svg', { viewBox: `0 0 ${s.plan.width} ${s.plan.height}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
            const px = (x, y) => { const uv = camera.toPlan(s.plan, x, y); return [uv[0] * s.plan.width, uv[1] * s.plan.height]; };
            for (const r of s.rooms) {
              const d = [];
              for (let i = 0; i + 5 < r.tris.length; i += 6) { const a = px(r.tris[i], r.tris[i + 1]); const b = px(r.tris[i + 2], r.tris[i + 3]); const c = px(r.tris[i + 4], r.tris[i + 5]); d.push(`M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}L${c[0].toFixed(1)} ${c[1].toFixed(1)}Z`); }
              layer.append(svg('path', { class: 'dm-photo-room', d: d.join('') }));
            }
            for (const r of s.rooms) {
              const m = camera.middleOf(r);
              if (!m || !r.name) continue;
              const at = px(m[0], m[1]);
              const label = svg('text', { class: 'dm-photo-room-name', x: at[0].toFixed(1), y: at[1].toFixed(1), 'font-size': String(Math.round(s.plan.width / 32)) });
              label.textContent = r.name;
              layer.append(label);
            }
            refs.marker = svg('g', { class: 'dm-photo-marker' });
            layer.append(refs.marker); refs.planLayer = layer; showWindow();
            fig.append(layer);
            const pointAt = (e) => { const b = fig.getBoundingClientRect(); return camera.toModel(photoWindow.of(s.plan, s.win), (e.clientX - b.left) / Math.max(1, b.width), (e.clientY - b.top) / Math.max(1, b.height)); };
            /** Where on the model the plan was taken hold of, while it is moved. @type {number[]|null} */ let held = null;
            const hold = (e) => { try { fig.setPointerCapture(e.pointerId); } catch (_e) { /* a synthetic event */ } };
            /** The fingers on the plan, by pointer, and what the camera was before the first of them: two fingers zoom and move the plan, and what the first did on its way is taken back. @type {Map<number, number[]>} */
            const fingers = new Map(); let before = /** @type {any} */ (null); let pinched = false;
            const between = () => { const [a, b] = Array.from(fingers.values()); return { clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2, far: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])) }; };
            fig.addEventListener('pointerdown', (e) => {
              if (e.pointerType === 'touch') {
                if (!fingers.size) { pinched = false; before = { cam: Object.assign({}, s.cam), from: Object.assign({}, s.from), placed: s.placed, tool: s.tool }; }
                fingers.set(e.pointerId, [e.clientX, e.clientY]);
                if (fingers.size > 1) { e.preventDefault(); if (!pinched && before) { Object.assign(s, before); drawTools(); update(); } pinched = true; held = null; dragging = false; hold(e); return; }
              }
              const p = pointAt(e);
              if (s.tool === 'pan' || e.button === 1) { e.preventDefault(); fig.focus({ preventScroll: true }); held = p; hold(e); return; }
              if (s.tool === 'place') placeAt(p[0], p[1]); else { aimAt(p[0], p[1]); dragging = true; hold(e); }
            });
            fig.addEventListener('pointermove', (e) => {
              if (fingers.has(e.pointerId)) {
                const was = fingers.size === 2 ? between() : null; fingers.set(e.pointerId, [e.clientX, e.clientY]);
                if (was) { const now = between(); zoom(now.far / was.far, pointAt(was)); const a = pointAt(was); const b = pointAt(now); setWindow(photoWindow.moved(s.plan, s.win, a[0] - b[0], a[1] - b[1])); return; }
                if (pinched) return;
              }
              if (held) { const p = pointAt(e); setWindow(photoWindow.moved(s.plan, s.win, held[0] - p[0], held[1] - p[1])); return; } if (dragging) { const p = pointAt(e); aimAt(p[0], p[1]); } });
            for (const type of ['pointerup', 'pointercancel']) fig.addEventListener(type, (e) => { fingers.delete(/** @type {PointerEvent} */ (e).pointerId); dragging = false; held = null; });
            // The page scrolls past the plan until the plan is the one in use.
            fig.addEventListener('wheel', (e) => { if (document.activeElement !== fig) return; e.preventDefault(); zoom(e.deltaY < 0 ? photoWindow.ZOOM : 1 / photoWindow.ZOOM, pointAt(e)); }, { passive: false });
            fig.addEventListener('keydown', (e) => {
              const keys = { ArrowUp: ['forward', 1], ArrowDown: ['forward', -1], ArrowLeft: ['heading', -1], ArrowRight: ['heading', 1] };
              const by = e.key === '+' || e.key === '=' ? photoWindow.ZOOM : e.key === '-' ? 1 / photoWindow.ZOOM : 0; if (by && !e.ctrlKey && !e.metaKey) { e.preventDefault(); zoom(by); return; }
              const step = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
              if (step && s.tool === 'pan') { e.preventDefault(); const m = photoWindow.of(s.plan, s.win).metresHigh / 8; setWindow(photoWindow.moved(s.plan, s.win, step[0] * m, step[1] * m)); return; }
              const k = keys[e.key];
              if (k) { e.preventDefault(); nudge(k[0], k[1]); }
            });
            body = fig;
          }
          replace(refs.plan, storeySel, h('p', { class: 'dm-help dm-xs', 'data-photo-storey-from': s.from.storey, text: hint }), refs.tools, body, refs.room, refs.gps, refs.guess);
          drawTools();
        }
        /** The part of the plan shown now, on the page. */
        function showWindow() { if (!refs.planImg || !s.plan) return; photoWindow.dress(s.plan, s.win, refs.planImg, refs.planLayer); showSharp(); const k = Math.min(1, photoWindow.scaleOf(s.plan, s.win)); for (const x of refs.planLayer.querySelectorAll('text')) x.setAttribute('font-size', String(Math.round(s.plan.width / 32 * k * 10) / 10)); drawMarker(); }
        /** The part drawn anew over the plan's own picture while it fills what is shown; else that picture, and the part is drawn when the plan has rested. */
        function showSharp() {
          clearTimeout(resting); const fits = !!s.sharp && photoWindow.fills(s.plan, s.win, s.sharp);
          refs.planSharp.hidden = !fits; refs.planImg.hidden = fits;
          if (fits) { if (refs.planSharp.getAttribute('src') !== s.sharp.url) refs.planSharp.setAttribute('src', s.sharp.url); photoWindow.lay(s.plan, s.win, s.sharp, refs.planSharp); }
          if (s.win !== drawnFor && photoWindow.coarse(s.plan, s.win, fits ? s.sharp : s.plan)) resting = window.setTimeout(() => { sharpen().catch((err) => D.log('photo-place', 'sharp', err)); }, REST);
        }
        async function sharpen() {
          const st = s.storeys[s.storey]; const plan = s.plan; const win = s.win; if (!alive || !st || !plan) return;
          const got = await planOf(st, plan, win); if (s.win === win) drawnFor = win; // once for each window, whatever comes of it
          // Zoomed or moved meanwhile: the part asked for later is the one drawn, and this one is kept only if it still fills the view.
          if (!alive || s.plan !== plan || (s.win !== win && !photoWindow.fills(plan, s.win, got))) return;
          s.sharp = got; showSharp();
        }
        /** @param {any} win */
        function setWindow(win) { s.win = win; showWindow(); }
        /** The plan widened until the camera stands on it, after it was put somewhere without a tap. */
        function reach() { if (s.plan) setWindow(photoWindow.reaching(s.plan, s.win, s.cam.x, s.cam.y)); }
        const zoom = (by, at) => { if (s.plan) setWindow(photoWindow.zoomed(s.plan, s.win, by, at)); };
        function drawTools() {
          if (!refs.tools) return;
          if (refs.fig) refs.fig.title = t(s.tool === 'place' ? 'photo.plan.hint' : 'photo.tool.' + s.tool + '.hint');
          const tool = (id, icon) => ui.button({ label: t('photo.tool.' + id), icon, size: 'sm', pressed: String(s.tool === id), title: t('photo.tool.' + id + '.hint'), 'data-photo-tool': id, onClick: () => { s.tool = id; drawTools(); } });
          const look = (id, icon, go) => ui.button({ label: t('photo.plan.' + id), icon, size: 'sm', variant: 'ghost', 'icon-only': true, title: t('photo.plan.' + id + '.hint'), 'data-photo-zoom': id, onClick: go });
          replace(refs.tools, tool('place', 'map-pin'), tool('aim', 'rotate-cw'), tool('pan', 'move'), look('out', 'minus', () => zoom(1 / photoWindow.ZOOM)), look('in', 'plus', () => zoom(photoWindow.ZOOM)), look('whole', 'scan-line', () => setWindow(null)));
        }
        /** The camera's sliders and nudges, made once per photo and kept in step by update(). */
        function drawControls() {
          if (!refs.controls) return;
          if (!s.photo) { replace(refs.controls, h('p', { class: 'dm-help dm-small', text: t('photo.plan.first') })); refs.sliders = null; return; }
          const L = camera.LIMITS;
          refs.sliders = {};
          const slider = (key, min, max, step) => {
            const input = /** @type {any} */ (h('dm-input', { type: 'range', min: String(min), max: String(max), step: String(step), label: t('photo.' + key), 'data-photo-slider': key }));
            input.addEventListener('input', () => set({ [key]: input.value }));
            const value = h('span', { class: 'dm-small dm-mono', 'data-photo-value': key });
            refs.sliders[key] = { input, value };
            return h('div', { class: 'dm-stack-xs' }, input, value);
          };
          const eye = /** @type {any} */ (h('dm-input', { type: 'number', min: String(L.eyeMin), max: String(L.eyeMax), step: '0.05', label: t('photo.eye'), 'data-photo-eye': '' }));
          eye.addEventListener('change', () => set({ eye: eye.value }));
          refs.eye = eye; eye.setAttribute('help', t('photo.eye.help')); refs.eyeCut = h('p', { class: 'dm-warn dm-xs', role: 'status', hidden: true, 'data-photo-eye-cut': '', text: t('photo.eye.cut', { min: num(L.eyeMin), max: num(L.eyeMax) }) });
          const push = (what, sign, icon) => ui.button({ label: t(`photo.nudge.${what}.${sign > 0 ? 'up' : 'down'}`), icon, size: 'sm', variant: 'ghost', 'icon-only': true, 'data-photo-nudge': `${what}:${sign}`, onClick: () => nudge(what, sign) });
          replace(refs.controls,
            slider('heading', 0, 359, 1), slider('tilt', -L.tilt, L.tilt, 1), slider('fov', L.fovMin, L.fovMax, 0.5), eye, refs.eyeCut,
            h('p', { class: 'dm-help dm-xs', text: t('photo.nudge.help') }),
            h('div', { class: 'dm-row-wrap', 'data-photo-nudges': '' },
              push('forward', 1, 'arrow-up'), push('forward', -1, 'arrow-down'), push('side', -1, 'chevron-left'), push('side', 1, 'chevron-right'),
              push('heading', -1, 'rotate-ccw'), push('heading', 1, 'rotate-cw'), push('tilt', 1, 'chevron-up'), push('tilt', -1, 'chevron-down'),
              push('fov', -1, 'minus'), push('fov', 1, 'plus')));
        }
        /** The photo and the model from its camera, in the form chosen; the 3D view is made once per photo. */
        function drawCompare() {
          if (!refs.compare) return;
          if (hd) { hd.destroy(); hd = null; }
          if (!s.photo) { replace(refs.compare, h('p', { class: 'dm-help dm-small', text: t('photo.compare.first') })); return; }
          const form = /** @type {any} */ (h('dm-select', { label: t('photo.form'), 'data-photo-form': '' }));
          form.options = FORMS.map((f) => ({ value: f, label: t('photo.form.' + f) }));
          form.value = s.form;
          const opacity = /** @type {any} */ (h('dm-input', { type: 'range', min: '0', max: '100', step: '1', label: t('photo.opacity'), 'data-photo-opacity': '' }));
          opacity.value = String(s.opacity);
          const ratio = { aspectRatio: `${s.photo.width} / ${s.photo.height}` };
          const frame = (cls, inner, caption) => h('figure', { class: 'dm-photo-figure ' + cls }, h('div', { class: 'dm-photo-frame', style: ratio }, ...inner), h('figcaption', { class: 'dm-help dm-xs', text: caption }));
          refs.modelHost = h('div', { class: 'dm-photo-model', 'data-photo-model': '' });
          fit = photoFit.create({ photo: s.photo, floorName: () => (s.storeys[s.storey] || {}).name || '', cam: () => s.cam, view: () => hd, begin: () => { s.form = 'side'; form.value = 'side'; sync(); },
            apply: (c) => { Object.assign(s.cam, { x: c.x, y: c.y, eye: c.z - (Number(s.cam.floor) || 0), heading: c.heading, tilt: c.tilt, roll: c.roll, fov: c.fov }); s.placed = true; s.from.place = s.from.heading = s.from.fov = 'solved'; reach(); update(); } });
          refs.shot = h('img', { src: s.photo.url, alt: t('photo.alt', { name: s.photo.name }) });
          refs.board = h('div', { class: 'dm-photo-compare', 'data-form': s.form, 'data-photo-compare': '' },
            frame('dm-photo-shot', [refs.shot, fit.onPhoto], t('photo.caption.photo')),
            frame('dm-photo-drawn', [refs.modelHost, fit.onModel], t('photo.caption.model')));
          const sync = () => { refs.board.setAttribute('data-form', s.form); refs.board.style.setProperty('--dm-photo-opacity', String(s.opacity / 100)); opacityRow.hidden = s.form !== 'overlay'; };
          const opacityRow = h('div', null, opacity);
          form.addEventListener('change', () => { s.form = FORMS.includes(form.value) ? form.value : 'side'; sync(); });
          opacity.addEventListener('input', () => { s.opacity = Math.max(0, Math.min(100, Number(opacity.value) || 0)); sync(); });
          refs.modelError = h('p', { class: 'dm-error dm-small', hidden: true });
          replace(refs.compare, h('div', { class: 'dm-form-grid' }, form, opacityRow), fit.panel, refs.board, refs.modelError, h('p', { class: 'dm-help dm-xs', text: t('photo.compare.help') }));
          sync();
          const photo = s.photo;
          draw.render(refs.modelHost, { datasetId: ds.id }, { label: t('photo.caption.model') }).then((made) => {
            if (!alive || photo !== s.photo || !refs.modelHost.isConnected) { made.destroy(); return; }
            hd = made; update();
          }).catch((err) => { refs.modelError.hidden = false; refs.modelError.textContent = message(err); });
        }
        function drawSave() {
          if (!refs.save) return;
          if (!s.photo) { replace(refs.save, h('p', { class: 'dm-help dm-small', text: t('photo.compare.first') })); return; }
          const title = /** @type {any} */ (h('dm-input', { label: t('photo.topic'), 'data-photo-title': '' }));
          title.value = s.title;
          title.addEventListener('input', () => { s.title = String(title.value || ''); });
          const note = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '3', label: t('photo.note'), 'data-photo-note': '' }));
          note.value = s.note;
          note.addEventListener('input', () => { s.note = String(note.value || ''); });
          const off = !!s.busy || !s.plan;
          const done = s.saved ? h('p', { class: 'dm-small', 'data-photo-saved': s.saved.id }, t('photo.saved', { name: s.saved.name }), ' ',
            ui.button({ label: t('photo.saved.open'), size: 'sm', variant: 'ghost', title: t('photo.saved.open.hint'), onClick: () => { store.set({ selectedId: s.saved.id }); shell.activate('hantera'); } })) : null;
          replace(refs.save, title, note,
            h('p', { class: 'dm-help dm-xs', text: t('photo.save.help') }),
            h('div', { class: 'dm-row-wrap' },
              ui.button({ label: t('photo.save'), icon: 'message-square', variant: 'primary', loading: s.busy === 'save', disabled: off, title: t('photo.save.hint'), 'data-photo-save': '', onClick: () => saveIssue().catch(fail) }),
              s.server ? ui.button({ label: t(s.unsent ? 'photo.send.rest' : 'photo.send'), icon: 'share-2', size: 'sm', loading: s.busy === 'send', disabled: off, title: t('photo.send.hint', { server: s.server.connector.name, project: s.server.project }), 'data-photo-send': '', onClick: () => sendIssue().catch(fail) }) : null,
              ui.button({ label: t('photo.bcf'), icon: 'download', size: 'sm', loading: s.busy === 'bcf', disabled: off, title: t('photo.bcf.hint'), 'data-photo-bcf': '', onClick: () => downloadBcf().catch(fail) })),
            s.sent ? h('p', { class: 'dm-small', role: 'status', 'data-photo-sent': s.sent.guid, text: t('photo.sent', { title: s.sent.title, project: s.server.project }) }) : null,
            done);
        }
        /** The camera on the plan: as large on the screen however much of the plan is shown. */
        function drawMarker() {
          const c = s.cam;
          if (refs.marker && s.plan) {
            const k = photoWindow.scaleOf(s.plan, s.win); const cone = CONE * Math.max(1, k);
            const px = (x, y) => { const uv = camera.toPlan(s.plan, x, y); return [uv[0] * s.plan.width, uv[1] * s.plan.height]; };
            const half = camera.horizontalOf(c.fov, c.aspect) / 2;
            const ray = (deg, r) => { const d = camera.directionOf(deg, 0); return px(c.x + d[0] * r, c.y + d[1] * r); };
            const at = px(c.x, c.y); const left = ray(c.heading - half, cone); const right = ray(c.heading + half, cone); const ahead = ray(c.heading, cone * 1.2);
            const f = (p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
            const rough = s.from.place === 'gps' && s.gps ? svg('circle', { class: 'dm-photo-rough', cx: at[0].toFixed(1), cy: at[1].toFixed(1), r: (s.gps.error / s.plan.metresHigh * s.plan.height).toFixed(1), 'data-photo-gps-error': s.gps.error }) : null;
            refs.marker.replaceChildren(...(rough ? [rough] : []),
              svg('path', { class: 'dm-photo-cone', d: `M${f(at)}L${f(left)}L${f(right)}Z` }),
              svg('path', { class: 'dm-photo-arrow', d: `M${f(at)}L${f(ahead)}`, 'stroke-width': String(k * Math.max(1, s.plan.width / 300)) }),
              svg('circle', { class: 'dm-photo-spot', cx: at[0].toFixed(1), cy: at[1].toFixed(1), r: String(k * Math.max(3, s.plan.width / 90)) }));
          }
        }
        /** How far outside a storey a point lies, in metres; 0 on it. */
        function outsideOf(st, x, y) {
          return Math.hypot(...[x, y].map((v, i) => Math.max(st.box.min[i] - v, 0, v - st.box.max[i])));
        }
        /** What the photo's GPS position gave, with how far wrong it may be. */
        function gpsWords() {
          const g = s.gps; if (!g) return '';
          if (g.used) return s.from.place !== 'gps' ? '' : t(g.told ? 'photo.gps.told' : 'photo.gps.untold', { error: num(g.error, 1) });
          return t(g.mapped ? 'photo.gps.far' : 'photo.gps.unmapped', { distance: num(g.away, 0) });
        }
        /** What follows the camera: the cone on the plan, the room, the sliders, the 3D view and the inspector. */
        function update() {
          if (!alive) return;
          const c = s.cam;
          drawMarker();
          if (refs.room) {
            const r = roomNow();
            refs.room.setAttribute('data-photo-room', r ? r.name || String(r.id) : '');
            const far = s.plan && s.storeys[s.storey] ? outsideOf(s.storeys[s.storey], c.x, c.y) : 0; const gps = gpsWords(); refs.gps.textContent = gps; refs.gps.hidden = !gps; refs.guess.hidden = s.from.heading !== 'guess';
            refs.room.textContent = far >= 0.05 && !r ? t('photo.room.outside', { distance: num(far, 1) }) : !s.rooms.length ? t('photo.room.unknown') : r ? t('photo.room', { name: r.name || '#' + r.id }) : t('photo.room.none');
          }
          if (refs.sliders) {
            for (const [key, unit] of [['heading', '°'], ['tilt', '°'], ['fov', '°']]) {
              const sl = refs.sliders[key];
              if (String(sl.input.value) !== String(Math.round(c[key] * 2) / 2)) sl.input.value = String(Math.round(c[key] * 2) / 2);
              sl.value.textContent = num(c[key], 1) + ' ' + unit;
            }
            if (refs.eye && Number(refs.eye.value) !== c.eye) refs.eye.value = String(Math.round(c.eye * 1000) / 1000);
            if (refs.eyeCut) refs.eyeCut.hidden = !s.eyeCut;
          }
          if (refs.shot) refs.shot.style.transform = c.roll ? `rotate(${c.roll.toFixed(2)}deg)` : '';
          if (hd && s.photo) hd.setViewpoint({ perspective_camera: cameraNow() });
          if (fit) fit.moved();
          inspect();
        }
        /** The inspector: the camera in the model's coordinates and what the photo says. */
        function inspect() {
          if (!options.inspect) return;
          if (!s.photo) { options.inspect(h('p', { class: 'dm-help', 'data-pane-hint': '', text: t('photo.inspector.hint') })); return; }
          const cam = cameraNow(); const r = roomNow(); const st = s.storeys[s.storey];
          const kv = /** @type {any} */ (h('dm-kv'));
          const p = cam.camera_view_point;
          kv.items = [
            { label: t('photo.kv.photo'), value: s.photo.name },
            { label: t('photo.kv.storey'), value: st ? st.name : '–' },
            { label: t('photo.kv.room'), value: r ? r.name || '#' + r.id : '–' },
            { label: t('photo.kv.position'), value: `${num(p.x)}; ${num(p.y)}; ${num(p.z)} m` + (s.from.place ? ` (${t('photo.from.' + s.from.place)})` : '') },
            { label: t('photo.kv.heading'), value: `${num(s.cam.heading, 1)}°` + (s.from.heading ? ` (${[t('photo.from.' + s.from.heading), compassWords()].filter(Boolean).join('; ')})` : '') },
            { label: t('photo.kv.north'), value: t('photo.north.' + ((s.north && s.north.from) || 'model'), { deg: num(s.north ? s.north.rotation : 0, 1), convergence: num((s.north && s.north.convergence) || 0, 1) }) },
            { label: t('photo.tilt'), value: `${num(s.cam.tilt, 1)}°` },
            { label: t('photo.fov'), value: `${num(cam.field_of_view, 1)}° (${s.from.fov ? t('photo.from.' + s.from.fov) : t('photo.lens.short.' + s.photo.lens.from, { f35: num(s.photo.lens.f35, 1) })})` },
            { label: t('photo.kv.taken'), value: s.photo.exif.dateTimeOriginal ? String(s.photo.exif.dateTimeOriginal) : '–' },
          ];
          // One part alone in the inspector (F589): no heading, and what the values are is the tip of the facts (B-151).
          kv.setAttribute('title', t('photo.kv.help'));
          options.inspect(h('div', { class: 'dm-stack-sm', 'data-photo-inspector': '' }, kv));
        }
        function fail(err) {
          const text = message(err);
          shell.log(text, 'error');
          ui.toast.show(text, { kind: 'error' });
          s.busy = ''; if (alive) drawSave();
        }

        // ---- the topic -----------------------------------------------------------------------------------------
        /** The photo's bytes for the topic's document: in full resolution without EXIF, drawn upright again when the file turns it. */
        async function documentOf() {
          const p = s.photo;
          if ((Number(p.exif.orientation) || 1) > 1) {
            const c = canvasOf(p.width, p.height);
            /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')).drawImage(p.bitmap, 0, 0);
            return { bytes: await bytesOfCanvas(c, 'image/jpeg', 0.92), name: p.name.replace(/\.[^.]+$/, '') + '.jpg' };
          }
          return { bytes: exif.strip(p.bytes), name: p.name };
        }
        /** The two snapshots: the photo, and the model from the camera in the form chosen (beside the photo, over it, or alone). */
        async function snapshotsOf() {
          const p = s.photo;
          const [w, hgt] = sizeOf(p.width / p.height);
          const shot = canvasOf(w, hgt);
          /** @type {CanvasRenderingContext2D} */ (shot.getContext('2d')).drawImage(p.bitmap, 0, 0, w, hgt);
          const photo = { bytes: await bytesOfCanvas(shot), type: 'image/jpeg' };
          const urls = await draw.pictures(ds.id, [{ viewpoint: { perspective_camera: cameraNow() } }], { width: w, height: hgt });
          if (!urls[0]) throw new Error(t('model.err.webgl'));
          if (s.form === 'separate') return { photo, model: { bytes: Uint8Array.from(atob(urls[0].split(',')[1]), (ch) => ch.charCodeAt(0)), type: 'image/png' } };
          const drawn = await createImageBitmap(blobOfUrl(urls[0]));
          const out = s.form === 'side' ? canvasOf(w * 2, hgt) : canvasOf(w, hgt);
          const g = /** @type {CanvasRenderingContext2D} */ (out.getContext('2d'));
          g.drawImage(p.bitmap, 0, 0, w, hgt);
          if (s.form === 'side') g.drawImage(drawn, w, 0, w, hgt);
          else { g.globalAlpha = s.opacity / 100; g.drawImage(drawn, 0, 0, w, hgt); g.globalAlpha = 1; }
          try { drawn.close(); } catch (_e) { /* closed */ }
          return { photo, model: { bytes: await bytesOfCanvas(out), type: 'image/jpeg' } };
        }
        /** What was done with a photo's direction from magnetic north, while the direction is still the photo's. */
        const compassWords = () => (s.from.heading === 'exif' ? magnetic.wordsOf(s.compass, (v) => num(v, 1)) : '');
        /** The words of the topic: the person's note, the photo, the storey and room, and the camera. */
        function descriptionOf() {
          const cam = cameraNow(); const p = cam.camera_view_point; const r = roomNow(); const st = s.storeys[s.storey];
          return [s.note.trim(),
            t('photo.topic.photo', { name: s.photo.name, date: s.photo.exif.dateTimeOriginal ? String(s.photo.exif.dateTimeOriginal) : '–' }),
            t('photo.topic.where', { storey: st ? st.name : '–', room: r ? r.name || '#' + r.id : '–' }),
            t('photo.topic.camera', { x: num(p.x), y: num(p.y), z: num(p.z), heading: num(s.cam.heading, 1), tilt: num(s.cam.tilt, 1), fov: num(cam.field_of_view, 1) }), compassWords(), s.from.heading === 'guess' ? t('photo.topic.guess') : '',
            t('photo.topic.form.' + s.form)].filter(Boolean).join('\n');
        }
        /**
         * The placement as a BCF 3.0 file with one topic: the viewpoint with the camera and the photo, the viewpoint with the same
         * camera and the model, and the photo as a document. @returns {Promise<{blob: Blob, topic: any, camera: any}>}
         */
        async function bcfFile(as) {
          const { meta, author, cam, shots, doc, topic } = await partsOf(as);
          const view = (snapshot) => ({ viewpoint: { guid: bcfXml.newGuid(), perspective_camera: cam }, snapshot });
          const blob = await bcfXml.write([{ topic, comments: [], header: bcfXml.headerOf(meta), viewpoints: [view(shots.photo), view(shots.model)], documents: [{ filename: doc.name, description: t('photo.document', { name: s.photo.name }), bytes: doc.bytes }] }], { projectName: meta ? meta.name : ds.name, author });
          return { blob, topic, camera: cam };
        }
        /** The parts of the issue: the topic's words, the camera, the two pictures and the photo in full without EXIF. @param {string} [as] the author as the review lets it leave */
        async function partsOf(as) {
          if (!s.photo || !s.plan) throw new Error(t('photo.err.unplaced'));
          const meta = await datasets.get(ds.id);
          const author = bcfXml.authorOf(null, as === undefined ? await comments.author() : as);
          const cam = cameraNow();
          const shots = await snapshotsOf();
          const doc = await documentOf();
          const topic = { guid: bcfXml.newGuid(), title: (s.title.trim() || t('photo.topic.title', { name: s.photo.name })).slice(0, 255), description: descriptionOf(), topic_type: 'Inspection', topic_status: 'Open', creation_date: new Date().toISOString(), creation_author: author };
          return { meta, author, cam, shots, doc, topic };
        }
        /** Spara som ärende: the topic as a local issue, a dataset of BCF topics with the file as its original. */
        async function saveIssue() {
          if (s.busy) return null;
          s.busy = 'save'; s.snapped = false; drawSave();
          try {
            const made = await bcfFile();
            const name = t('photo.issue.name', { title: made.topic.title });
            const importer = await D.ensure(['cde'], () => D.require('io/importers/bcf'));
            const meta = await importer.importFile(new File([made.blob], ctx.services.files.safeName(name, 'bcfzip'), { type: 'application/zip' }), {}, name);
            s.saved = { id: meta.id, name: meta.name, topic: made.topic.guid, seen: !!s.snapped };
            const msg = t('photo.saved', { name: meta.name });
            shell.log(msg, 'ok');
            ui.toast.show(msg, { kind: 'ok' });
            return meta;
          } finally { s.busy = ''; if (alive) drawSave(); }
        }
        /**
         * Skapa ärende på servern: the topic with its views on the server the model came from, after the review. A break halfway keeps
         * what is left (`s.unsent`), and the next press sends only that.
         */
        async function sendIssue() {
          if (s.busy || !s.server) return null;
          const { opencde, connector } = s.server;
          // Opened before anything is awaited, while the click still counts (Firefox).
          const early = opencde.signedIn(connector) ? null : opencde.openLoginWindow(connector);
          const drop = () => { if (early && !early.closed) { try { early.close(); } catch (_e) { /* already gone */ } } };
          s.busy = 'send'; s.sent = null; drawSave();
          try {
            if (!opencde.signedIn(connector)) { if (!opencde.redirectUri()) throw new Error(t('issues.err.file')); await opencde.login(connector, { window: early }); }
            const photoSend = D.require('ui/share/photo-send');
            if (!s.unsent) {
              const p = await partsOf();
              s.unsent = await photoSend.prepare(ctx, s.server, p.meta, { topic: p.topic, camera: p.cam, photo: p.shots.photo, model: p.shots.model, doc: p.doc });
            }
            if (!s.unsent) return null;
            const topic = await photoSend.send(s.server, s.unsent, (text, kind) => shell.log(text, kind));
            const title = s.unsent.body.title;
            s.unsent = null; s.sent = { guid: String((topic && topic.guid) || ''), title };
            const msg = t('photo.sent', { title, project: s.server.project });
            shell.log(msg, 'ok'); ui.toast.show(msg, { kind: 'ok' });
            return topic;
          } catch (err) {
            // The server refused the topic: the next press starts over, with the words and the camera as they are then.
            if (s.unsent && !D.require('api/issue-drafts').waits(s.unsent)) s.unsent = null;
            // The net went away on the way: what matters is that the issue waits, not how a browser may refuse a call (G730).
            if (s.unsent && D.require('api/issue-drafts').isOffline(err)) { D.log('photo-place', err); throw new Error(t(s.unsent.topic ? 'photo.send.part' : 'photo.send.none')); }
            throw err;
          } finally { drop(); s.busy = ''; if (alive) drawSave(); }
        }
        /** Ladda ned BCF: the same topic as a file on the computer. */
        async function downloadBcf() {
          if (s.busy) return null;
          s.busy = 'bcf'; drawSave();
          try {
            const saved = await (await D.ensure(['share'], () => D.require('ui/share/review'))).saveBcf(ctx, { project: ds.name, file: (x) => x.topic.title, build: (author) => bcfFile(author) });
            if (!saved) return null;
            const made = saved.made;
            shell.log(t('photo.bcf.saved', { name: made.topic.title }), 'ok');
            return made.blob;
          } finally { s.busy = ''; if (alive) drawSave(); }
        }
        /**
         * Whether the app's choice of a dataset should go back to the model: the issue just saved is chosen by the app as every new
         * dataset is, and the placement stays open instead; the person's own choice of it later is kept.
         */
        function holds(id) {
          if (s.busy === 'save') { s.snapped = true; return true; }
          if (s.saved && s.saved.id === id && !s.saved.seen) { s.saved.seen = true; return true; }
          return false;
        }
        function destroy() {
          alive = false; clearTimeout(resting);
          if (hd) { hd.destroy(); hd = null; }
          if (s.photo) { URL.revokeObjectURL(s.photo.url); try { s.photo.bitmap.close(); } catch (_e) { /* closed */ } }
        }

        drawAll();
        // A model from a server can get its issue there at once.
        datasets.get(ds.id).then((meta) => D.require('ui/share/photo-send').serverOf(meta)).then((server) => { if (alive && server) { s.server = server; drawSave(); } }).catch((err) => D.log('photo-place', 'the model\'s server', err));
        return { el, state: s, usePhoto, openPlaced, openSolved, placedList, setStorey, placeAt, aimAt, set, nudge, cameraNow, roomNow, bcfFile, saveIssue, sendIssue, downloadBcf, holds, destroy, get view() { return hd; }, get fit() { return fit; } };
      }
      return { card, create, sendToPhone, plansFor, phoneTables, FORMS };
    });
})();
