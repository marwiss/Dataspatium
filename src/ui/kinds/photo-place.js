// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Foto i modellen (PLAN 13, decision B-82): a photo taken in a building placed in its IFC model afterwards, in Kontrollera. The
 * person chooses the photo (a file, or a picture of an image collection), whose EXIF gives the field of view (data/photo-camera),
 * the time and the position; chooses the storey (suggested from the GPS altitude and the site's elevation, else the lowest); taps on
 * the storey's plan (the orthographic picture of its elements cut 1.2 m above the floor, as the AI's plan tool draws it, with the
 * rooms and their names) to set the place, and on the plan again or drags to set the direction; sets the tilt, the eye height
 * (1.6 m) and the field of view, and nudges them in small steps. The model is drawn from that camera in the live 3D view beside the
 * photo, over it with a slider for how much of the model shows, or as a picture of its own. *Spara som ärende* makes a BCF 3.0
 * topic (data/bcf-xml) with a viewpoint with the camera and the photo as its snapshot, a viewpoint with the same camera and the
 * model's picture (in the form chosen), and the photo in full resolution as a document, all without EXIF, and imports it as a local
 * issue (io/importers/bcf); the file can also be downloaded. Nothing leaves the computer here: the issue goes to a CDE through Dela
 * as every dataset does, through the review (ui/share/review), which offers the choices for its pictures.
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
  D.define('ui/kinds/photo-place', ['ui/base', 'data/datasets', 'data/kinds', 'data/model', 'data/dataset-files', 'data/exif', 'data/bcf-xml', 'data/photo-camera', 'data/photo-plans', 'viz/model-draw', 'engines/ifc', 'data/comments', 'data/geo'],
    (base, datasets, kinds, model, dsFiles, exif, bcfXml, camera, plansMod, draw, ifc, comments, geo) => {
      const { h, t, i18n, replace } = base;
      /** The forms of the comparison: side by side, on top of each other, or as pictures of their own. */
      const FORMS = ['side', 'overlay', 'separate'];
      /** The long side of the pictures of the model and of the photo's snapshot, in pixels (BCF allows 1500). */
      const PICTURE = 1200;
      /** The radius of the camera's cone on the plan, in metres. */
      const CONE = 3;
      const NS = 'http://www.w3.org/2000/svg';
      const svg = (tag, attrs = {}) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); return el; };
      const message = (err) => String((err && err.message) || err);
      const num = (v, n = 2) => i18n.formatNumber(Number(v) || 0, { maximumFractionDigits: n });

      /** The box of some elements (the model without odd ones when null) in the model's own coordinates, Z up. */
      function extentOf(meshes, ids) {
        const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
        const boxes = ids ? ids.map((id) => meshes.stats.get(id)).filter(Boolean) : [meshes.focus];
        for (const b of boxes) {
          for (let i = 0; i < 8; i++) {
            const p = draw.toIfc(meshes.coordination, [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]);
            for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; }
          }
        }
        return Number.isFinite(min[0]) ? { min, max } : { min: [-1, -1, 0], max: [1, 1, 3] };
      }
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
       */
      function card(ctx, onOpen, onPhone) {
        return h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'photo' },
          h('h3', { text: t('photo.title') }),
          h('p', { class: 'dm-help', text: t('photo.card.help') }),
          h('div', { class: 'dm-row-wrap' }, ctx.ui.button({ label: t('photo.open'), icon: 'image', size: 'sm', title: t('photo.open.hint'), 'data-photo-open': '', onClick: onOpen }),
            onPhone ? ctx.ui.button({ label: t('photo.phone'), icon: 'smartphone', size: 'sm', variant: 'ghost', title: t('photo.phone.hint'), 'data-photo-phone': '', onClick: onPhone }) : null));
      }

      // ---- the model: storeys, site, room names and rooms -------------------------------------------------------
      /** A storey: its elements with geometry, their box and the floor (its elevation when the elements agree, else their lowest point). */
      function storeyOf(meshes, name, elevation, ids) {
        const box = extentOf(meshes, ids);
        const floor = typeof elevation === 'number' && elevation >= box.min[2] - 1 && elevation <= box.max[2] ? elevation : box.min[2];
        return { name, elevation, ids, box, floor };
      }
      /**
       * What the placement and the phone's drawings read of a model: its meshes, its storeys with their elements, the site and the
       * rooms' names. @param {any} ds
       */
      async function modelOf(ds) {
        const meta = await datasets.get(ds.id);
        const meshes = await draw.meshesOf(ds.id);
        const engine = (await datasets.ensureOpen(ds.id)).engine;
        const rows = async (sql, params) => { try { const r = await engine.exec(sql, params); return r[0] ? r[0].values : []; } catch (_e) { return []; } };
        const storeys = [];
        for (const st of (meta && meta.model && Array.isArray(meta.model.storeys) ? meta.model.storeys : [])) {
          const ids = (await rows('select id from data where lower(vaning) = lower(?)', [String(st.name)])).map((r) => Number(r[0])).filter((id) => meshes.byElement.has(id));
          if (ids.length) storeys.push(storeyOf(meshes, String(st.name), st.elevation, ids));
        }
        if (!storeys.length) storeys.push(storeyOf(meshes, t('photo.storey.whole'), null, null));
        const site = await rows("select attribut from _entities where typ = 'IfcSite' limit 1");
        const names = new Map((await rows("select id, namn, tagg from data where typ = 'IfcSpace'")).map((r) => [Number(r[0]), [r[1], r[2]].filter(Boolean).join(' ')]));
        return { meshes, storeys, site: site.length ? camera.siteOf(String(site[0][0])) : null, names };
      }
      /** The rooms of the model (web-ifc does not draw them in 3D), with their names; none for a model without its file. */
      async function roomsOfModel(ds, names) {
        try {
          const file = await model.original(ds.id);
          if (!file) return [];
          return (await ifc.spaces(file.bytes)).map((r) => Object.assign(r, { name: names.get(r.id) || '' }));
        } catch (err) { D.log('photo-place', 'rooms', err); return []; }
      }
      /** The light drawings of the model's storeys for the phone (data/photo-plans). @param {any} ds */
      async function plansFor(ds) {
        const m = await modelOf(ds);
        const rooms = await roomsOfModel(ds, m.names);
        const { north } = await northFor(ds);
        return await plansMod.build({ storeys: m.storeys, meshes: m.meshes, rooms, north: { rotation: north.rotation, from: north.from }, toModel: plansMod.affineOf((p) => draw.toIfc(m.meshes.coordination, p)) });
      }
      /** The part of a large IFC file read for its north: the whole file up to 64 MB, else its first 16 MB, where exporters write it. */
      const NORTH_WHOLE = 64 * 1024 * 1024;
      const NORTH_HEAD = 16 * 1024 * 1024;
      /**
       * The model's north (data/photo-camera northOf) from its IFC file, and a projection of GPS positions into its map conversion's
       * CRS when the app can convert it (data/geo fromWgs84: SWEREF 99 and its compound codes with RH 2000, the Nordic UTM, TM35FIN and
       * GK zones, RT 90, ISN93, Web Mercator); +Y and no projection for a model without one or in another system.
       * @param {any} ds @returns {Promise<{north: any, project: ((lat: number, lon: number) => number[])|null}>}
       */
      async function northFor(ds) {
        try {
          const file = await model.original(ds.id);
          if (!file) return { north: Object.assign({}, camera.MODEL_NORTH), project: null };
          const bytes = file.bytes.length > NORTH_WHOLE ? file.bytes.subarray(0, NORTH_HEAD) : file.bytes;
          const north = camera.northOf(new TextDecoder('latin1').decode(bytes));
          let code = north.from === 'map' ? geo.crsCode(north.crs) : null;
          if (code && code >= 5845 && code <= 5857) code = code === 5845 ? 3006 : code - 5846 + 3007;
          const project = code && geo.fromWgs84(18, 60, code) ? (lat, lon) => /** @type {number[]} */ (geo.fromWgs84(lon, lat, code)) : null;
          return { north, project };
        } catch (err) { D.log('photo-place', 'north', err); return { north: Object.assign({}, camera.MODEL_NORTH), project: null }; }
      }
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
          cam: /** @type {any} */ ({ x: 0, y: 0, floor: 0, eye: camera.EYE, heading: 0, tilt: 0, fov: 50, aspect: 4 / 3 }), placed: false, tool: 'place', form: 'side', opacity: 50,
          title: '', note: '', busy: '', snapped: false, error: '', saved: /** @type {any} */ (null), from: { storey: '', place: '', heading: '' }, site: /** @type {any} */ (null), names: new Map(), meshes: /** @type {any} */ (null),
        };
        let hd = null; let alive = true; let token = 0; let dragging = false;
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
        /** The storey's plan: its elements from above with north up, cut 1.2 m above the floor, and where the picture lies. */
        async function planOf(st) {
          const centre = [(st.box.min[0] + st.box.max[0]) / 2, (st.box.min[1] + st.box.max[1]) / 2];
          const wide = Math.max(1, st.box.max[0] - st.box.min[0]); const high = Math.max(1, st.box.max[1] - st.box.min[1]);
          const width = 900; const height = Math.round(Math.max(360, Math.min(900, width * high / wide)));
          // Straight down from above the storey (a hair to the south, so that north stays up), framing it with a margin.
          const metres = Math.max(high, wide * height / width) * 1.12;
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
          s.saved = null; s.placed = false; s.tool = 'place';
          s.cam = Object.assign({}, s.cam, { fov: lens.fov, aspect: bitmap.width / bitmap.height, tilt: 0 });
          s.from.heading = '';
          await loadModel();
          // EXIF's direction is a bearing from north; the model's north turns it (IfcMapConversion or TrueNorth, else +Y).
          if (typeof ex.direction === 'number') { s.cam.heading = camera.headingFromBearing(ex.direction, s.north); s.from.heading = 'exif'; }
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
          s.cam.floor = st.floor; s.plan = null; s.error = '';
          drawPlan();
          const mine = ++token;
          try {
            const plan = await planOf(st);
            if (!alive || mine !== token) return;
            if (!s.allRooms) s.allRooms = await roomsOf();
            s.plan = plan;
            s.rooms = camera.roomsOn(s.allRooms, st.floor);
            if (!s.placed) {
              const p = opts.gps && s.photo ? camera.pointOf(s.site, Number(s.photo.exif.lat), Number(s.photo.exif.lon), s.north, s.project) : null;
              const on = p && p[0] >= st.box.min[0] && p[0] <= st.box.max[0] && p[1] >= st.box.min[1] && p[1] <= st.box.max[1];
              const at = on ? p : [(st.box.min[0] + st.box.max[0]) / 2, (st.box.min[1] + st.box.max[1]) / 2];
              s.cam.x = at[0]; s.cam.y = at[1]; s.from.place = on ? 'gps' : '';
            }
          } catch (err) { s.error = message(err); shell.log(s.error, 'error'); }
          if (!alive || mine !== token) return;
          drawPlan(); drawSave(); update();
        }
        /** Put the camera at a point of the model (the person's tap on the plan); the next tap sets the direction. */
        function placeAt(x, y) { s.cam.x = x; s.cam.y = y; s.placed = true; s.from.place = 'plan'; s.tool = 'aim'; drawTools(); update(); }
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
          s.note = row[7] ? String(row[7]) : '';
          s.placedFrom = entry;
          drawSave(); update();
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
        /** Change some of the camera's values (heading, tilt, eye, fov, x, y). */
        function set(patch) {
          const L = camera.LIMITS;
          for (const [k, v] of Object.entries(patch || {})) {
            const n = Number(v);
            if (!Number.isFinite(n)) continue;
            if (k === 'heading') s.cam.heading = ((n % 360) + 360) % 360;
            else if (k === 'tilt') s.cam.tilt = Math.max(-L.tilt, Math.min(L.tilt, n));
            else if (k === 'fov') s.cam.fov = Math.max(L.fovMin, Math.min(L.fovMax, n));
            else if (k === 'eye') s.cam.eye = Math.max(L.eyeMin, Math.min(L.eyeMax, n));
            else if (k === 'x' || k === 'y') s.cam[k] = n;
          }
          update();
        }
        function nudge(what, sign) { s.cam = camera.nudged(s.cam, what, sign); if (what === 'forward' || what === 'side') s.placed = true; update(); }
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
              picture.value = '';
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
          refs.room = h('p', { class: 'dm-small', 'data-photo-room': '' });
          let body;
          if (!s.plan) body = s.error ? h('p', { class: 'dm-error dm-small', 'data-photo-error': '', text: s.error }) : h('dm-progress', { indeterminate: true, label: t('photo.plan.drawing') });
          else {
            const fig = h('div', { class: 'dm-photo-plan', tabindex: '0', role: 'application', 'aria-label': t('photo.plan.aria'), title: t('photo.plan.hint'), 'data-photo-plan': '' }, h('img', { src: s.plan.url, alt: '' }));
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
            layer.append(refs.marker);
            fig.append(layer);
            const pointAt = (e) => { const b = fig.getBoundingClientRect(); return camera.toModel(s.plan, (e.clientX - b.left) / Math.max(1, b.width), (e.clientY - b.top) / Math.max(1, b.height)); };
            fig.addEventListener('pointerdown', (e) => {
              const p = pointAt(e);
              if (s.tool === 'place') placeAt(p[0], p[1]); else { aimAt(p[0], p[1]); dragging = true; try { fig.setPointerCapture(e.pointerId); } catch (_e) { /* a synthetic event */ } }
            });
            fig.addEventListener('pointermove', (e) => { if (dragging) { const p = pointAt(e); aimAt(p[0], p[1]); } });
            fig.addEventListener('pointerup', () => { dragging = false; });
            fig.addEventListener('keydown', (e) => {
              const keys = { ArrowUp: ['forward', 1], ArrowDown: ['forward', -1], ArrowLeft: ['heading', -1], ArrowRight: ['heading', 1] };
              const k = keys[e.key];
              if (k) { e.preventDefault(); nudge(k[0], k[1]); }
            });
            body = fig;
          }
          replace(refs.plan, storeySel, h('p', { class: 'dm-help dm-xs', 'data-photo-storey-from': s.from.storey, text: hint }), refs.tools, body, refs.room);
          drawTools();
        }
        function drawTools() {
          if (!refs.tools) return;
          const tool = (id, icon) => ui.button({ label: t('photo.tool.' + id), icon, size: 'sm', pressed: String(s.tool === id), title: t('photo.tool.' + id + '.hint'), 'data-photo-tool': id, onClick: () => { s.tool = id; drawTools(); } });
          replace(refs.tools, tool('place', 'map-pin'), tool('aim', 'rotate-cw'));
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
          refs.eye = eye;
          const push = (what, sign, icon) => ui.button({ label: t(`photo.nudge.${what}.${sign > 0 ? 'up' : 'down'}`), icon, size: 'sm', variant: 'ghost', 'icon-only': true, 'data-photo-nudge': `${what}:${sign}`, onClick: () => nudge(what, sign) });
          replace(refs.controls,
            slider('heading', 0, 359, 1), slider('tilt', -L.tilt, L.tilt, 1), slider('fov', L.fovMin, L.fovMax, 0.5), eye,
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
          const frame = (cls, inner, caption) => h('figure', { class: 'dm-photo-figure ' + cls }, h('div', { class: 'dm-photo-frame', style: ratio }, inner), h('figcaption', { class: 'dm-help dm-xs', text: caption }));
          refs.modelHost = h('div', { class: 'dm-photo-model', 'data-photo-model': '' });
          refs.board = h('div', { class: 'dm-photo-compare', 'data-form': s.form, 'data-photo-compare': '' },
            frame('dm-photo-shot', h('img', { src: s.photo.url, alt: t('photo.alt', { name: s.photo.name }) }), t('photo.caption.photo')),
            frame('dm-photo-drawn', refs.modelHost, t('photo.caption.model')));
          const sync = () => { refs.board.setAttribute('data-form', s.form); refs.board.style.setProperty('--dm-photo-opacity', String(s.opacity / 100)); opacityRow.hidden = s.form !== 'overlay'; };
          const opacityRow = h('div', null, opacity);
          form.addEventListener('change', () => { s.form = FORMS.includes(form.value) ? form.value : 'side'; sync(); });
          opacity.addEventListener('input', () => { s.opacity = Math.max(0, Math.min(100, Number(opacity.value) || 0)); sync(); });
          refs.modelError = h('p', { class: 'dm-error dm-small', hidden: true });
          replace(refs.compare, h('div', { class: 'dm-form-grid' }, form, opacityRow), refs.board, refs.modelError, h('p', { class: 'dm-help dm-xs', text: t('photo.compare.help') }));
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
              ui.button({ label: t('photo.bcf'), icon: 'download', size: 'sm', loading: s.busy === 'bcf', disabled: off, title: t('photo.bcf.hint'), 'data-photo-bcf': '', onClick: () => downloadBcf().catch(fail) })),
            done);
        }
        /** What follows the camera: the cone on the plan, the room, the sliders, the 3D view and the inspector. */
        function update() {
          if (!alive) return;
          const c = s.cam;
          if (refs.marker && s.plan) {
            const px = (x, y) => { const uv = camera.toPlan(s.plan, x, y); return [uv[0] * s.plan.width, uv[1] * s.plan.height]; };
            const half = camera.horizontalOf(c.fov, c.aspect) / 2;
            const ray = (deg, r) => { const d = camera.directionOf(deg, 0); return px(c.x + d[0] * r, c.y + d[1] * r); };
            const at = px(c.x, c.y); const left = ray(c.heading - half, CONE); const right = ray(c.heading + half, CONE); const ahead = ray(c.heading, CONE * 1.2);
            const f = (p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
            refs.marker.replaceChildren(
              svg('path', { class: 'dm-photo-cone', d: `M${f(at)}L${f(left)}L${f(right)}Z` }),
              svg('path', { class: 'dm-photo-arrow', d: `M${f(at)}L${f(ahead)}`, 'stroke-width': String(Math.max(1, s.plan.width / 300)) }),
              svg('circle', { class: 'dm-photo-spot', cx: at[0].toFixed(1), cy: at[1].toFixed(1), r: String(Math.max(3, s.plan.width / 90)) }));
          }
          if (refs.room) {
            const r = roomNow();
            refs.room.setAttribute('data-photo-room', r ? r.name || String(r.id) : '');
            refs.room.textContent = !s.rooms.length ? t('photo.room.unknown') : r ? t('photo.room', { name: r.name || '#' + r.id }) : t('photo.room.none');
          }
          if (refs.sliders) {
            for (const [key, unit] of [['heading', '°'], ['tilt', '°'], ['fov', '°']]) {
              const sl = refs.sliders[key];
              if (String(sl.input.value) !== String(Math.round(c[key] * 2) / 2)) sl.input.value = String(Math.round(c[key] * 2) / 2);
              sl.value.textContent = num(c[key], 1) + ' ' + unit;
            }
            if (refs.eye && Number(refs.eye.value) !== c.eye) refs.eye.value = String(c.eye);
          }
          if (hd && s.photo) hd.setViewpoint({ perspective_camera: cameraNow() });
          inspect();
        }
        /** The inspector: the camera in the model's coordinates and what the photo says. */
        function inspect() {
          if (!options.inspect) return;
          if (!s.photo) { options.inspect(h('p', { class: 'dm-help', text: t('photo.inspector.hint') })); return; }
          const cam = cameraNow(); const r = roomNow(); const st = s.storeys[s.storey];
          const kv = /** @type {any} */ (h('dm-kv'));
          const p = cam.camera_view_point;
          kv.items = [
            { label: t('photo.kv.photo'), value: s.photo.name },
            { label: t('photo.kv.storey'), value: st ? st.name : '–' },
            { label: t('photo.kv.room'), value: r ? r.name || '#' + r.id : '–' },
            { label: t('photo.kv.position'), value: `${num(p.x)}; ${num(p.y)}; ${num(p.z)} m` + (s.from.place ? ` (${t('photo.from.' + s.from.place)})` : '') },
            { label: t('photo.kv.heading'), value: `${num(s.cam.heading, 1)}°` + (s.from.heading ? ` (${t('photo.from.' + s.from.heading)})` : '') },
            { label: t('photo.kv.north'), value: t('photo.north.' + ((s.north && s.north.from) || 'model'), { deg: num(s.north ? s.north.rotation : 0, 1) }) },
            { label: t('photo.tilt'), value: `${num(s.cam.tilt, 1)}°` },
            { label: t('photo.fov'), value: `${num(cam.field_of_view, 1)}° (${t('photo.lens.short.' + s.photo.lens.from, { f35: num(s.photo.lens.f35, 1) })})` },
            { label: t('photo.kv.taken'), value: s.photo.exif.dateTimeOriginal ? String(s.photo.exif.dateTimeOriginal) : '–' },
          ];
          options.inspect(h('div', { class: 'dm-stack-sm', 'data-photo-inspector': '' }, h('h4', { text: t('photo.kv.title') }), kv, h('p', { class: 'dm-help dm-small', text: t('photo.kv.help') })));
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
        /** The words of the topic: the person's note, the photo, the storey and room, and the camera. */
        function descriptionOf() {
          const cam = cameraNow(); const p = cam.camera_view_point; const r = roomNow(); const st = s.storeys[s.storey];
          return [s.note.trim(),
            t('photo.topic.photo', { name: s.photo.name, date: s.photo.exif.dateTimeOriginal ? String(s.photo.exif.dateTimeOriginal) : '–' }),
            t('photo.topic.where', { storey: st ? st.name : '–', room: r ? r.name || '#' + r.id : '–' }),
            t('photo.topic.camera', { x: num(p.x), y: num(p.y), z: num(p.z), heading: num(s.cam.heading, 1), tilt: num(s.cam.tilt, 1), fov: num(cam.field_of_view, 1) }),
            t('photo.topic.form.' + s.form)].filter(Boolean).join('\n');
        }
        /**
         * The placement as a BCF 3.0 file with one topic: the viewpoint with the camera and the photo, the viewpoint with the same
         * camera and the model, and the photo as a document. @returns {Promise<{blob: Blob, topic: any, camera: any}>}
         */
        async function bcfFile() {
          if (!s.photo || !s.plan) throw new Error(t('photo.err.unplaced'));
          const meta = await datasets.get(ds.id);
          const author = bcfXml.authorOf(null, await comments.author());
          const cam = cameraNow();
          const shots = await snapshotsOf();
          const doc = await documentOf();
          const topic = { guid: bcfXml.newGuid(), title: (s.title.trim() || t('photo.topic.title', { name: s.photo.name })).slice(0, 255), description: descriptionOf(), topic_type: 'Inspection', topic_status: 'Open', creation_date: new Date().toISOString(), creation_author: author };
          const view = (snapshot) => ({ viewpoint: { guid: bcfXml.newGuid(), perspective_camera: cam }, snapshot });
          const blob = await bcfXml.write([{ topic, comments: [], header: bcfXml.headerOf(meta), viewpoints: [view(shots.photo), view(shots.model)], documents: [{ filename: doc.name, description: t('photo.document', { name: s.photo.name }), bytes: doc.bytes }] }], { projectName: meta ? meta.name : ds.name, author });
          return { blob, topic, camera: cam };
        }
        /** Spara som ärende: the topic as a local issue, a dataset of BCF topics with the file as its original. */
        async function saveIssue() {
          if (s.busy) return null;
          s.busy = 'save'; s.snapped = false; drawSave();
          try {
            const made = await bcfFile();
            const name = t('photo.issue.name', { title: made.topic.title });
            const importer = await D.ensure(['families'], () => D.require('io/importers/bcf'));
            const meta = await importer.importFile(new File([made.blob], ctx.services.files.safeName(name, 'bcfzip'), { type: 'application/zip' }), {}, name);
            s.saved = { id: meta.id, name: meta.name, topic: made.topic.guid, seen: !!s.snapped };
            const msg = t('photo.saved', { name: meta.name });
            shell.log(msg, 'ok');
            ui.toast.show(msg, { kind: 'ok' });
            return meta;
          } finally { s.busy = ''; if (alive) drawSave(); }
        }
        /** Ladda ned BCF: the same topic as a file on the computer. */
        async function downloadBcf() {
          if (s.busy) return null;
          s.busy = 'bcf'; drawSave();
          try {
            const made = await bcfFile();
            ctx.services.files.download(made.blob, ctx.services.files.safeName(made.topic.title, 'bcfzip'));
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
          alive = false;
          if (hd) { hd.destroy(); hd = null; }
          if (s.photo) { URL.revokeObjectURL(s.photo.url); try { s.photo.bitmap.close(); } catch (_e) { /* closed */ } }
        }

        drawAll();
        return { el, state: s, usePhoto, openPlaced, placedList, setStorey, placeAt, aimAt, set, nudge, cameraNow, roomNow, bcfFile, saveIssue, downloadBcf, holds, destroy, get view() { return hd; } };
      }
      return { card, create, sendToPhone, plansFor, phoneTables, FORMS };
    });
})();
