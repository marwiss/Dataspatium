// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A photo placed in a building on the phone (PLAN 13, decision B-82: placed by hand): a field form made for a model brings the light
 * drawings of its storeys (data/photo-plans), and each row of it is a photo with its place. The person chooses the storey, presses
 * where they stand on its plan and drags towards where they look (or turns the arrow with the buttons), and takes or chooses the
 * photo, whose EXIF gives the field of view as on the computer (data/photo-camera). The place, the direction and the field of view
 * travel with the row (`place`) back to the computer like every field row, where Kontrollera's Foto i modellen opens it placed.
 * *Kompass* proposes the direction and the tilt from DeviceOrientation (on iOS after its permission, asked on the press); the
 * photo's EXIF direction does so too. Both are turned from magnetic north to true north (data/magnetic), and into the model by its north (the drawings'
 * `north`, on the computer from IfcMapConversion with the meridian convergence, or from TrueNorth). Nothing here uses the network; the drawing is SVG in the model's own metres with
 * the project's north (+Y) up, and a small arrow shows where north on the earth lies.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('mobile/photo', ['ui/base', 'ui/basic', 'data/photo-camera', 'data/exif', 'data/magnetic'], (base, basic, camera, exif, magnetic) => {
    const { h, t, i18n, replace } = base;
    const button = basic.button;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = (tag, attrs = {}) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); return el; };
    /** The radius of the camera's cone on the plan, in metres, and the step of the turning buttons in degrees. */
    const CONE = 3;
    const TURN = 5;
    /** How far (metres) a drag must reach from the place before it turns the arrow. */
    const AIM_FROM = 0.2;
    const num = (v, n = 1) => i18n.formatNumber(Number(v) || 0, { maximumFractionDigits: n });
    const wrap = (a) => ((a % 360) + 360) % 360;
    const DEG = Math.PI / 180;
    /** How long the compass is listened to, in milliseconds, and how many readings are enough. */
    const COMPASS_WAIT = 2500;
    const COMPASS_READINGS = 3;

    /**
     * Where the back camera looks from a DeviceOrientation reading: the device's -Z axis turned by alpha (about Z, here from north
     * as an absolute reading has it), beta (about X) and gamma (about Y) as the W3C specification orders them, as a bearing
     * (degrees clockwise from north) and a tilt (degrees above the horizon). The screen's own turning does not matter, since the
     * camera's axis is the same in portrait and landscape.
     * @param {number} alpha @param {number} beta @param {number} gamma @returns {{bearing: number, tilt: number}}
     */
    function cameraBearing(alpha, beta, gamma) {
      const a = alpha * DEG; const b = beta * DEG; const g = gamma * DEG;
      const x = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
      const y = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
      const z = -Math.cos(b) * Math.cos(g);
      return { bearing: Math.round(wrap(Math.atan2(x, y) / DEG) * 10) / 10, tilt: Math.round(Math.asin(Math.max(-1, Math.min(1, z))) / DEG * 10) / 10 };
    }
    /**
     * A few readings of the compass, the last one kept: an absolute reading (deviceorientationabsolute, or `absolute` set), or iOS's
     * webkitCompassHeading with its alpha. On iOS the permission is asked first, so this must run from a press.
     * @param {EventTarget} target @param {{wait?: number}} [options] @returns {Promise<{bearing: number, tilt: number}>}
     */
    function readCompass(target, options = {}) {
      const Ev = /** @type {any} */ (globalThis).DeviceOrientationEvent;
      const asked = Ev && typeof Ev.requestPermission === 'function' ? Ev.requestPermission() : Promise.resolve('granted');
      return Promise.resolve(asked).then((answer) => {
        if (answer !== 'granted') throw new Error(t('photo.m.compass.denied'));
        return new Promise((resolve, reject) => {
          let last = null; let count = 0; let timer = 0;
          const done = () => {
            clearTimeout(timer);
            target.removeEventListener('deviceorientationabsolute', on);
            target.removeEventListener('deviceorientation', on);
            if (last) resolve(last); else reject(new Error(t('photo.m.compass.none')));
          };
          function on(ev) {
            const e = /** @type {any} */ (ev);
            if (typeof e.beta !== 'number' || typeof e.gamma !== 'number') return;
            let alpha = null;
            if (typeof e.webkitCompassHeading === 'number') alpha = wrap(360 - e.webkitCompassHeading);
            else if ((ev.type === 'deviceorientationabsolute' || e.absolute === true) && typeof e.alpha === 'number') alpha = e.alpha;
            if (alpha === null) return;
            last = cameraBearing(alpha, e.beta, e.gamma);
            if (++count >= COMPASS_READINGS) done();
          }
          target.addEventListener('deviceorientationabsolute', on);
          target.addEventListener('deviceorientation', on);
          timer = setTimeout(done, options.wait || COMPASS_WAIT);
        });
      });
    }

    /**
     * The frame of a storey's drawing: its box with a margin, as an SVG view box in metres where y is turned so that north is up.
     * @param {{box: number[]}} storey @returns {{x: number, y: number, w: number, h: number}}
     */
    function frameOf(storey) {
      const b = storey.box;
      const w = Math.max(1, b[2] - b[0]); const hgt = Math.max(1, b[3] - b[1]);
      const m = 0.06 * Math.max(w, hgt) + 0.5;
      return { x: b[0] - m, y: -(b[3] + m), w: w + 2 * m, h: hgt + 2 * m };
    }
    /** A point of the drawing (fractions of its width and height from the top left) in the model's coordinates. */
    const toModel = (f, u, v) => [Math.round((f.x + u * f.w) * 100) / 100, Math.round(-(f.y + v * f.h) * 100) / 100];

    /**
     * The lens of a photo from its file: EXIF read from its start, and its size; the default lens when it has neither.
     * @param {Blob} file @returns {Promise<{fov: number, f35: number, from: string, aspect: number, direction: number|null, magnetic: any}>}
     */
    async function lensOf(file) {
      let ex = null; let width = 4; let height = 3;
      try {
        const head = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
        if (head[0] === 0xFF && head[1] === 0xD8) ex = exif.parse(head);
      } catch (err) { D.log('photo', 'exif', err); }
      try { const bitmap = await createImageBitmap(file); width = bitmap.width; height = bitmap.height; bitmap.close(); } catch (_e) { /* the size from EXIF or the default */ }
      const lens = camera.fovOf(ex, width, height);
      const told = magnetic.trueBearing(ex);
      return Object.assign(lens, { aspect: width / height, direction: told.bearing === null ? null : wrap(told.bearing), magnetic: told.magnetic });
    }

    class PhotoPlace {
      /** @param {any} field the field app (mobile/field) */
      constructor(field) {
        this.field = field;
        /** The storey chosen last, kept for the next row. */
        this.storeyName = '';
        this.tool = 'place';
        this.els = null;
      }
      /** Whether the form brings drawings of a model. */
      active() { const f = this.field.form; return !!(f && f.plans && Array.isArray(f.plans.storeys) && f.plans.storeys.length); }
      storeys() { return this.field.form.plans.storeys; }
      /** The model's north as the computer read it (IfcMapConversion, TrueNorth or +Y). */
      north() { return this.field.form.plans.north || { rotation: 0, from: 'model' }; }
      /**
       * Kompass: the direction and the tilt from the phone's sensors, turned into the model. Runs from the press, which iOS needs
       * for its permission. @returns {Promise<boolean>} whether a reading was had
       */
      async compass() {
        const e = this.field.edit;
        if (!e || !e.place) { this.showNote(t('photo.m.compass.first')); return false; }
        if (!('DeviceOrientationEvent' in globalThis) && !this.field.app.options.compassTarget) { this.showNote(t('photo.m.compass.none')); return false; }
        this.showNote(t('photo.m.compass.busy'));
        try {
          const r = await readCompass(this.field.app.options.compassTarget || globalThis, { wait: this.field.app.options.compassWait });
          if (this.field.edit !== e || !e.place) return false;
          e.place.tilt = Math.max(-camera.LIMITS.tilt, Math.min(camera.LIMITS.tilt, r.tilt));
          // Android's rotation vector and iOS's compass both tell from magnetic north: turned to true north where the phone or the building is.
          const at = e.position || this.north().at || {};
          const told = magnetic.trueBearing({ direction: r.bearing, directionRef: 'M', lat: at.lat, lon: at.lon, dateTime: new Date().toISOString() });
          e.compass = told.magnetic;
          this.setHeading(camera.headingFromBearing(told.bearing, this.north()), 'compass');
          this.showNote('');
          return true;
        } catch (err) { this.showNote(String((err && err.message) || err)); return false; }
      }
      showNote(text) { if (this.els && this.els.note) { this.els.note.textContent = text; this.els.note.hidden = !text; } }
      /** The storey of the row being filled in: its place's, else the one chosen last, else the first. */
      storeyIndex(e) {
        const list = this.storeys();
        const name = (e.place && e.place.storey) || e.storeyName || this.storeyName;
        const i = list.findIndex((s) => s.name === name);
        return i >= 0 ? i : 0;
      }
      /** A new row starts on the storey chosen last, with the arrow where the last one pointed. */
      prepare(e) { if (!e.storeyName) e.storeyName = this.storeyName; }

      // ---- the place and the direction ----
      /** Put the camera at a point of the storey; the arrow keeps its direction. */
      placeAt(x, y) {
        const e = this.field.edit;
        if (!e) return;
        const st = this.storeys()[this.storeyIndex(e)];
        const lens = e.lens || {};
        const proposed = !e.place && typeof lens.direction === 'number' ? { heading: camera.headingFromBearing(lens.direction, this.north()), from: 'exif' } : {};
        e.place = Object.assign({ heading: 0, tilt: 0, from: 'plan' }, proposed, e.place || {}, { storey: st.name, x, y, fov: typeof lens.fov === 'number' ? lens.fov : (e.place && e.place.fov) || camera.fovOf(null, 4, 3).fov });
        this.tool = 'aim';
        this.drawTools();
        this.changed();
      }
      /** Turn the arrow towards a point of the storey. */
      aimAt(x, y) {
        const e = this.field.edit;
        if (!e || !e.place) return;
        if (Math.hypot(x - e.place.x, y - e.place.y) < AIM_FROM) return;
        e.place.heading = camera.headingOf(x - e.place.x, y - e.place.y);
        e.place.from = 'plan';
        this.changed();
      }
      /** Set the heading (degrees clockwise from the model's north) and where it came from. */
      setHeading(heading, from) {
        const e = this.field.edit;
        if (!e || !e.place) return;
        e.place.heading = Math.round(wrap(heading) * 10) / 10;
        e.place.from = from;
        this.changed();
      }
      turn(sign) { const e = this.field.edit; if (e && e.place) this.setHeading(e.place.heading + TURN * sign, 'plan'); }
      setStorey(index) {
        const e = this.field.edit;
        if (!e) return;
        const st = this.storeys()[Math.max(0, Math.min(this.storeys().length - 1, Number(index) || 0))];
        e.storeyName = st.name; this.storeyName = st.name;
        // A place belongs to its storey: another storey asks for a new one.
        if (e.place && e.place.storey !== st.name) e.place = null;
        this.tool = 'place';
        this.draw();
        this.field.changed();
      }
      /** The photo's lens, read when it is taken: its field of view goes with the place. @param {Blob} file */
      async usePhoto(file) {
        const e = this.field.edit;
        if (!e) return;
        e.lens = await lensOf(file);
        if (e.place) {
          e.place.fov = e.lens.fov;
          // The photo's own direction, when it has one and the person has not set another yet.
          if (typeof e.lens.direction === 'number' && e.place.from !== 'plan' && e.place.from !== 'compass') { e.place.heading = camera.headingFromBearing(e.lens.direction, this.north()); e.place.from = 'exif'; }
        }
        this.update();
      }
      changed() { this.update(); this.field.changed(); }

      // ---- drawing ----
      /** The card of the place: the storey, its drawing, the tools and what the place says. @param {any} e */
      section(e) {
        this.prepare(e);
        const els = { plan: h('div', { class: 'dm-m-plan-host' }), info: h('p', { class: 'dm-help', 'data-photo-m-info': '', 'aria-live': 'polite' }), error: h('p', { class: 'dm-field-error', role: 'alert', hidden: '' }), tools: h('div', { class: 'dm-m-plan-tools' }), note: h('p', { class: 'dm-help', 'data-photo-m-note': '', hidden: '' }) };
        this.els = els;
        const list = this.storeys();
        const storey = /** @type {any} */ (h('dm-select', { label: t('photo.m.storey'), 'data-photo-m-storey': '' }));
        storey.options = list.map((s, i) => ({ value: String(i), label: s.name }));
        storey.value = String(this.storeyIndex(e));
        storey.addEventListener('change', () => this.setStorey(Number(storey.value)));
        this.draw();
        return h('section', { class: 'dm-m-card', 'data-photo-m': '' }, h('h2', { text: t('photo.m.title') }), h('p', { class: 'dm-help', text: t('photo.m.help') }),
          list.length > 1 ? storey : null, els.plan, els.tools, els.note, els.info, els.error);
      }
      draw() {
        const e = this.field.edit; const els = this.els;
        if (!e || !els) return;
        const st = this.storeys()[this.storeyIndex(e)];
        const f = frameOf(st);
        const plan = svg('svg', { class: 'dm-m-plan', viewBox: `${f.x} ${f.y} ${f.w} ${f.h}`, preserveAspectRatio: 'none', role: 'application', tabindex: '0', 'aria-label': t('photo.m.plan.aria', { name: st.name }), 'data-photo-m-plan': st.name });
        plan.style.aspectRatio = `${f.w} / ${f.h}`;
        const d = [];
        for (const r of st.rooms || []) {
          const p = [];
          for (let i = 0; i + 5 < r.tris.length; i += 6) p.push(`M${r.tris[i]} ${-r.tris[i + 1]}L${r.tris[i + 2]} ${-r.tris[i + 3]}L${r.tris[i + 4]} ${-r.tris[i + 5]}Z`);
          plan.append(svg('path', { class: 'dm-m-plan-room', d: p.join('') }));
          for (let i = 0; i + 3 < r.outline.length; i += 4) d.push(`M${r.outline[i]} ${-r.outline[i + 1]}L${r.outline[i + 2]} ${-r.outline[i + 3]}`);
        }
        plan.append(svg('path', { class: 'dm-m-plan-outline', d: d.join('') }));
        const w = [];
        for (let i = 0; i + 3 < st.walls.length; i += 4) w.push(`M${st.walls[i]} ${-st.walls[i + 1]}L${st.walls[i + 2]} ${-st.walls[i + 3]}`);
        plan.append(svg('path', { class: 'dm-m-plan-wall', d: w.join('') }));
        const size = Math.max(0.3, f.w / 28);
        for (const r of st.rooms || []) {
          const m = r.name ? camera.middleOf(r) : null;
          if (!m) continue;
          const label = svg('text', { class: 'dm-m-plan-name', x: m[0], y: -m[1], 'font-size': size });
          label.textContent = r.name;
          plan.append(label);
        }
        // North on the earth, in the corner: the model's +Y unless the model says otherwise.
        const n = this.north();
        const nd = camera.directionOf(camera.headingFromBearing(0, n), 0);
        const at = [f.x + f.w - 1.5 * size, f.y + 1.5 * size];
        const tip = [at[0] + nd[0] * size, at[1] - nd[1] * size];
        const northMark = svg('g', { class: 'dm-m-plan-north', 'data-photo-m-north': n.from });
        northMark.append(svg('path', { d: `M${at[0] - nd[0] * size} ${at[1] + nd[1] * size}L${tip[0]} ${tip[1]}` }));
        const nText = svg('text', { x: tip[0] + nd[0] * size * 0.6, y: tip[1] - nd[1] * size * 0.6, 'font-size': size });
        nText.textContent = t('photo.m.north');
        northMark.append(nText);
        plan.append(northMark);
        this.marker = svg('g', { class: 'dm-m-plan-marker' });
        plan.append(this.marker);
        let dragging = false;
        const pointAt = (ev) => { const b = plan.getBoundingClientRect(); return toModel(f, (ev.clientX - b.left) / Math.max(1, b.width), (ev.clientY - b.top) / Math.max(1, b.height)); };
        plan.addEventListener('pointerdown', (ev) => {
          ev.preventDefault();
          const p = pointAt(ev);
          if (this.tool === 'place' || !e.place) this.placeAt(p[0], p[1]); else this.aimAt(p[0], p[1]);
          dragging = true;
          try { plan.setPointerCapture(ev.pointerId); } catch (_e) { /* a synthetic event */ }
        });
        plan.addEventListener('pointermove', (ev) => { if (dragging) { const p = pointAt(ev); this.aimAt(p[0], p[1]); } });
        const stop = () => { dragging = false; this.drawTools(); };
        plan.addEventListener('pointerup', stop);
        plan.addEventListener('pointercancel', stop);
        plan.addEventListener('keydown', (ev) => { if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') { ev.preventDefault(); this.turn(ev.key === 'ArrowLeft' ? -1 : 1); } });
        this.frame = f;
        replace(els.plan, plan);
        this.drawTools();
        this.update();
      }
      drawTools() {
        const els = this.els; const e = this.field.edit;
        if (!els || !e) return;
        const tool = (id, ic) => button({ label: t('photo.tool.' + id), icon: ic, pressed: String(this.tool === id), title: t('photo.m.tool.' + id + '.hint'), 'data-photo-m-tool': id, onClick: () => { this.tool = id; this.drawTools(); } });
        const turn = (sign, ic) => button({ label: t(sign < 0 ? 'photo.m.turn.left' : 'photo.m.turn.right'), icon: ic, 'icon-only': true, disabled: !e.place, 'data-photo-m-turn': String(sign), onClick: () => this.turn(sign) });
        const compass = button({ label: t('photo.m.compass'), icon: 'smartphone', disabled: !e.place, title: t('photo.m.compass.hint'), 'data-photo-m-compass': '', onClick: () => { this.compass().catch((err) => D.log('photo', 'compass', err)); } });
        replace(els.tools, tool('place', 'map-pin'), tool('aim', 'rotate-cw'), turn(-1, 'rotate-ccw'), turn(1, 'rotate-cw'), compass);
      }
      /** What follows the place: the cone on the drawing, the room and the values. */
      update() {
        const e = this.field.edit; const els = this.els;
        if (!e || !els) return;
        const st = this.storeys()[this.storeyIndex(e)];
        const p = e.place;
        if (this.marker) {
          if (!p) this.marker.replaceChildren();
          else {
            const lens = e.lens || { aspect: 4 / 3 };
            const half = camera.horizontalOf(p.fov || 50, lens.aspect || 4 / 3) / 2;
            const ray = (deg, r) => { const dir = camera.directionOf(deg, 0); return `${p.x + dir[0] * r} ${-(p.y + dir[1] * r)}`; };
            const r = Math.max(0.15, this.frame.w / 80);
            this.marker.replaceChildren(
              svg('path', { class: 'dm-m-plan-cone', d: `M${p.x} ${-p.y}L${ray(p.heading - half, CONE)}L${ray(p.heading + half, CONE)}Z` }),
              svg('path', { class: 'dm-m-plan-arrow', d: `M${p.x} ${-p.y}L${ray(p.heading, CONE * 1.2)}` }),
              svg('circle', { class: 'dm-m-plan-spot', cx: p.x, cy: -p.y, r }));
          }
        }
        if (!p) { els.info.textContent = t('photo.m.none'); return; }
        const room = camera.roomAt(st.rooms || [], p.x, p.y);
        els.info.setAttribute('data-photo-m-room', room ? room.name || String(room.id) : '');
        els.info.textContent = [room ? t('photo.room', { name: room.name || '#' + room.id }) : (st.rooms || []).length ? t('photo.room.none') : '',
          t('photo.m.value', { heading: num(p.heading), fov: num(p.fov) }) + (p.tilt ? ' ' + t('photo.m.tilt', { tilt: num(p.tilt) }) : ''),
          t('photo.m.from.' + (p.from === 'compass' || p.from === 'exif' ? p.from : 'plan')), p.from === 'exif' && e.lens ? magnetic.wordsOf(e.lens.magnetic, num) : p.from === 'compass' ? magnetic.wordsOf(e.compass, num) : ''].filter(Boolean).join(' · ');
      }
      /** The message of a row without a place, from the form's check. @param {string} message */
      showError(message) { if (this.els) { this.els.error.textContent = message; this.els.error.hidden = !message; } }
      leave() { this.els = null; this.marker = null; }
    }

    return { PhotoPlace, frameOf, toModel, lensOf, cameraBearing, readCompass, TURN };
  });
})();
