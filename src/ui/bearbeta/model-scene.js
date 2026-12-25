// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How the model is shown in 3D, for the model view (ui/bearbeta/model-view): the panel *3D-bilden* in the inspector with the
 * contours, the shading and the filled sections (P-354, viz/model-looks), and the sun with its shadows for a day and a time (P-329,
 * data/sun, viz/model-sun), the storeys and the marked elements drawn apart (P-431, viz/model-explode), and small pictures
 * from three sides beside the view (P-431, viz/model-sides). The choices are the view's, not the model's: they follow
 * from one drawing to the next (`attach`), also to another version of the model, and never go into the IFC file. The panel *Sparade
 * vyer* (P-357) keeps views by name with the model: the camera and the section as a BCF viewpoint, the files hidden, the elements
 * hidden and the design alternatives shown (P-2550, data/view-visibility: BCF's visibility), the colouring and the picture's choices, in the dataset's `_meta.savedViews`, a viewing aid as the underlays are; each can be copied as a link (P-431, data/view-link), as can the view that shows. While the view is walked or flown in
 * it has buttons for the fingers (P-439), and what a walk may pass, the doors, is told to viz/model-walk.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/model-scene', ['ui/base', 'ui/basic', 'data/datasets', 'data/bcf-xml', 'data/sun', 'viz/sun-path', 'viz/model-explode', 'data/deep-link', 'platform/files', 'ui/overlays'], (base, basic, datasets, bcfXml, sunAt, sunPath, explode, deepLink, files, overlays) => {
    const { h, t, i18n, replace } = base;
    /** The looks with a switch each, in the panel's order. */
    const LOOKS = ['contours', 'shade', 'caps'];
    /** The classes a walk passes: a door opens, and the rest has nothing to walk into. */
    const PASSED = ['IfcDoor', 'IfcDoorStandardCase', 'IfcOpeningElement', 'IfcOpeningStandardCase', 'IfcVirtualElement', 'IfcSpace', 'IfcAnnotation', 'IfcGrid'];
    /** The buttons for walking and flying: the key each holds, its icon and its place in the pad. */
    const PAD = [['w', 'chevron-up', 'ahead'], ['ArrowLeft', 'chevron-left', 'left'], ['s', 'chevron-down', 'back'], ['ArrowRight', 'chevron-right', 'right'], ['e', 'arrow-up', 'rise'], ['q', 'arrow-down', 'sink']];
    /** The sides of the small pictures, by the standard views' names, and how far marked elements are drawn apart at most. */
    const SIDES = ['top', 'front', 'right']; const SPREAD = 3;
    /** The looks chosen, for as long as the app is open. */
    const looks = { contours: false, shade: false, caps: true };
    const two = (n) => String(n).padStart(2, '0');
    const dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

    /**
     * @param {{handle: () => any, render: () => void, model: () => any, files: () => Array<{slot: number, id: string, placed?: any}>, idOf: (slot: number, id: number) => number, view: () => {view: any, hidden: string[], colorBy: string}|null, showView: (v: any) => Promise<any>, shared: () => Promise<{filter: any, only: string[], many: boolean}>, moved: () => void, film: () => void, saved: () => void}} view
     *   shared: what a link to the view says of the filter and the elements shown alone; handle: the 3D view drawn now (viz/model-draw), or null; render: the inspector drawn again; model: the dataset; view: the 3D
     *   view as it stands; showView: a view kept shown; moved: the storeys drawn apart or together, so that the section's box is another; film: the film between the views opened or closed; saved: the views kept are others; files, idOf: the linked files drawn, and an element's id in the view by its file's
     */
    function create(view) {
      const s = { open: false, looks, viewsOpen: false, views: /** @type {any[]} */ ([]), others: /** @type {Array<{model: string, view: any}>} */ ([]), name: '', error: '', gone: '', at: '',
        /** Metres between the storeys drawn apart; 0 together. `levels` the elements by level for `levelsFor`, the drawing they were read for. */
        apart: 0, levels: /** @type {Array<{ids: number[], level: number}>|null} */ (null), levelsFor: /** @type {any} */ (null), levelsRead: Promise.resolve(),
        /** The marked elements drawn apart: how many times their distance from their centre, and which. */
        spread: { by: 0, ids: /** @type {number[]} */ ([]), few: false }, sides: false,
        /** The sun: shown, its day and its minutes past midnight in the computer's time; `place` the model's for it (undefined while unread). */
        sun: { on: false, path: false, day: dayOf(new Date()), minutes: 720, place: /** @type {any} */ (undefined) } };
      const viewsEl = h('div', { class: 'dm-stack-sm', 'data-model-views': '' });
      const el = h('div', { class: 'dm-stack-sm', 'data-model-scene': '' });

      function looksPart() {
        return h('div', { class: 'dm-stack-xs' }, ...LOOKS.map((k) => {
          const sw = /** @type {any} */ (h('dm-switch', { label: t('model.scene.' + k), title: t('model.scene.' + k + '.tip'), 'data-model-look': k }));
          sw.checked = s.looks[k];
          sw.addEventListener('change', () => { s.looks[k] = !!sw.checked; const hd = view.handle(); if (hd) hd.setLooks({ [k]: s.looks[k] }); });
          return sw;
        }));
      }
      // ---- the sun (P-329) -----------------------------------------------------------------------------------
      /** The moment chosen, in the computer's own time zone. */
      const moment = () => new Date(`${s.sun.day}T${two(Math.floor(s.sun.minutes / 60))}:${two(s.sun.minutes % 60)}:00`);
      /** Where the sun stands then, or null without a place or a day. */
      function sunNow() {
        const when = moment(); const p = s.sun.place;
        return p && Number.isFinite(when.getTime()) ? Object.assign(sunAt.position(when, p.lat, p.lon), { when }) : null;
      }
      function applySun() {
        const hd = view.handle(); if (!hd) return;
        const at = s.sun.on ? sunNow() : null;
        hd.setSun(at ? sunAt.towards(at, s.sun.place) : null);
        const lines = at && s.sun.path ? sunPath.linesOf(sunDay(), s.sun.place, hd.boundsIfc(null)) : null;
        hd.setSunPath(lines, lines && at && at.altitude > 0 ? lines.at(at) : null);
        return lines;
      }
      /** The day chosen at the model's place (data/sun dayOf), worked out once. @type {{key: string, day: any}} */ let sunRead = { key: '', day: null };
      function sunDay() {
        const p = s.sun.place; const key = [s.sun.day, p.lat, p.lon].join(' ');
        if (sunRead.key !== key) sunRead = { key, day: sunAt.dayOf(new Date(`${s.sun.day}T00:00:00`), p.lat, p.lon) };
        return sunRead.day;
      }
      /** When the sun rises, stands highest and sets that day, to the minute. */
      function sunTimes() {
        const d = sunDay(); const at = (/** @type {Date} */ x) => { const m = new Date(Math.round(x.getTime() / 60000) * 60000); return `${two(m.getHours())}:${two(m.getMinutes())}`; };
        const noon = t('model.sun.noon', { time: at(d.noon.when), height: i18n.formatNumber(Math.round(d.noon.altitude * 10) / 10) });
        return d.always ? t('model.sun.always.' + d.always) + (d.always === 'up' ? ' ' + noon : '') : [d.rise ? t('model.sun.rise', { time: at(d.rise) }) : '', noon, d.set ? t('model.sun.set', { time: at(d.set) }) : ''].filter(Boolean).join(' · ');
      }
      /** The model seen from the sun, without perspective: what shows is what it reaches. */
      function seeFromSun() {
        const hd = view.handle(); const at = sunNow(); if (!hd || !at || at.altitude <= 0) return;
        const box = hd.boundsIfc(null); hd.fitPoints([box.min, box.max], { towards: sunAt.towards(at, s.sun.place) });
      }
      /** @param {boolean} [again] the model has changed since the place was read */
      async function readPlace(again) {
        const ds = view.model(); if (!ds || (s.sun.place !== undefined && !again)) return;
        const place = await sunAt.placeOf(ds.id).catch((err) => { D.log('model-scene', err); return null; });
        const now = view.model(); if (!now || now.id !== ds.id || (again && JSON.stringify(place) === JSON.stringify(s.sun.place))) return;
        s.sun.place = place;
        if (!place) s.sun.on = false;
        applySun(); if (s.open) render();
      }
      function sunPart() {
        const { sun } = s; const sw = /** @type {any} */ (h('dm-switch', { label: t('model.sun'), title: t('model.sun.tip'), disabled: sun.place ? null : '', 'data-model-sun-switch': '' }));
        sw.checked = sun.on;
        sw.addEventListener('change', () => { sun.on = !!sw.checked; applySun(); render(); });
        if (sun.place === undefined) return h('div', { class: 'dm-stack-xs' }, sw, h('p', { class: 'dm-help dm-xs', text: t('element.edit.loading') }));
        if (!sun.place) return h('div', { class: 'dm-stack-xs' }, sw, h('p', { class: 'dm-help dm-small', 'data-model-sun-none': '', text: t('model.sun.none') }));
        if (!sun.on) return sw;
        const p = sun.place; const n = (v, d) => i18n.formatNumber(Math.round(v * 10 ** d) / 10 ** d);
        const said = h('p', { class: 'dm-small', role: 'status', 'data-model-sun-stands': '' }); const clock = h('span', { class: 'dm-small', 'data-model-sun-clock': '' });
        const times = h('p', { class: 'dm-help dm-small', 'data-model-sun-times': '' });
        const from = /** @type {any} */ (basic.button({ label: t('model.sun.from'), icon: 'sun', size: 'sm', title: t('model.sun.from.tip'), 'data-model-sun-from': '', onClick: seeFromSun }));
        const path = /** @type {any} */ (h('dm-switch', { label: t('model.sun.path'), title: t('model.sun.path.tip'), 'data-model-sun-path': '' })); path.checked = sun.path;
        path.addEventListener('change', () => { sun.path = !!path.checked; const lines = applySun(); if (lines) view.handle().fitPoints(lines.ring.concat(...lines.arcs)); });
        const say = () => {
          const at = sunNow(); times.textContent = at ? sunTimes() : ''; from.disabled = !at || at.altitude <= 0; clock.textContent = `${two(Math.floor(sun.minutes / 60))}:${two(sun.minutes % 60)}`;
          said.textContent = !at ? t('model.sun.noday') : t(at.altitude > 0 ? 'model.sun.stands' : 'model.sun.down', { height: n(Math.abs(at.altitude), 1), azimuth: n(at.azimuth, 1) });
        };
        const day = /** @type {any} */ (h('dm-input', { type: 'date', label: t('model.sun.day'), value: sun.day, inline: '', 'data-model-sun-day': '' }));
        day.addEventListener('change', () => { sun.day = String(day.value || ''); applySun(); say(); });
        const time = /** @type {any} */ (h('dm-input', { type: 'range', min: '0', max: '1435', step: '5', 'aria-label': t('model.sun.time'), 'data-model-sun-time': '' }));
        time.value = String(sun.minutes);
        time.addEventListener('input', () => { sun.minutes = Number(time.value) || 0; applySun(); say(); });
        say();
        return h('div', { class: 'dm-stack-xs' }, sw, day, h('div', { class: 'dm-row' }, h('strong', { class: 'dm-small', text: t('model.sun.time') }), clock), time, said, times, path, h('div', { class: 'dm-row-wrap' }, from),
          h('details', { class: 'dm-more', 'data-model-sun-method': p.from + ' ' + p.north }, h('summary', { text: t('model.sun.method') }), h('p', { class: 'dm-help dm-xs', text: [t('model.sun.method.' + p.from, { lat: n(p.lat, 4), lon: n(p.lon, 4) }), p.preset ? t('model.sun.method.preset') : '', t('model.sun.method.north.' + p.north),
            t('model.sun.method.zone', { zone: Intl.DateTimeFormat().resolvedOptions().timeZone || '' }), t('model.sun.method.how')].filter(Boolean).join(' ') })));
      }
      // ---- the storeys apart (P-431) -------------------------------------------------------------------------
      /** The elements of each storey of the model and its linked files, with the level the storey is on. */
      function readLevels(hd) {
        if (s.levelsFor === hd) return s.levelsRead;
        s.levelsFor = hd; s.levels = null;
        s.levelsRead = levelsIn(hd).catch((err) => { if (s.levelsFor === hd) s.levelsFor = null; throw err; });
        return s.levelsRead;
      }
      async function levelsIn(hd) {
        const files = view.files(); const storeys = [];
        for (const f of files.length ? files : [{ slot: 0, id: view.model().id }]) {
          const meta = f.slot ? await datasets.get(f.id) : view.model();
          const res = await (await datasets.ensureOpen(f.id)).engine.exec("select vaning, id from data where vaning is not null and vaning <> ''");
          const by = new Map(); for (const [name, id] of res[0] ? res[0].values : []) { const k = String(name); if (!by.has(k)) by.set(k, []); by.get(k).push(f.slot ? view.idOf(f.slot, Number(id)) : Number(id)); }
          // A linked file's storeys stand where the file is placed in the model.
          const up = f.placed && f.placed.matrix ? f.placed.matrix[13] : 0;
          for (const x of (meta && meta.model && meta.model.storeys) || []) if (by.has(String(x.name))) { storeys.push({ z: (Number(x.frame ? x.frame.origin[2] : x.elevation) || 0) + up, ids: by.get(String(x.name)) }); by.delete(String(x.name)); }
        }
        if (s.levelsFor !== hd) return;
        const at = explode.levelsOf(storeys.map((x) => x.z));
        s.levels = storeys.map((x, i) => ({ ids: x.ids, level: at[i] }));
        if (s.open) render();
      }
      const many = () => !!s.levels && s.levels.some((x) => x.level > 0);
      function applyApart(fit) {
        drawBar();
        const hd = view.handle(); if (!hd) return;
        const { by, ids } = s.spread; const spread = by > 0 ? { by, ids } : null;
        const go = hd.setApart(s.apart > 0 && many() ? s.levels.map((x) => ({ ids: x.ids, shift: [0, 0, x.level * s.apart] })) : null, spread);
        go.then((done) => { if (done && fit && view.handle() === hd) { view.moved(); const v = hd.view(); hd.fit(fit === 'spread' && spread ? ids : null, v.position.map((c, k) => c - v.target[k])); } }).catch((err) => D.log('model-scene', err));
      }
      /** Under the view while the panel is closed and something is drawn apart: what is, and the way back (G297). */
      const bar = h('div', { class: 'dm-whole-bar', role: 'status', 'data-model-apart-bar': '', hidden: true });
      function drawBar() {
        const some = s.spread.by > 0; const all = s.apart > 0 && many();
        bar.hidden = s.open || !(some || all);
        if (bar.hidden) { replace(bar); return; }
        replace(bar, h('span', { class: 'dm-grow', text: [all ? t('model.apart.bar') : '', some ? t('model.spread.bar', { n: s.spread.ids.length }) : ''].filter(Boolean).join(' ') }),
          basic.button({ label: t('model.apart.join'), icon: 'combine', size: 'sm', title: t('model.apart.join.tip'), 'data-model-apart-join': '', onClick: join }));
      }
      function join() { s.apart = 0; s.spread = { by: 0, ids: [], few: false }; applyApart(false); if (s.open) render(); view.moved(); }
      function apartPart() {
        if (s.levels && !many()) return h('p', { class: 'dm-help dm-small', 'data-model-apart-none': '', text: t('model.apart.none') });
        const value = h('span', { class: 'dm-small', 'data-model-apart-value': '' });
        const say = () => { value.textContent = s.apart ? t('model.apart.value', { m: i18n.formatNumber(s.apart) }) : t('model.apart.together'); };
        const range = /** @type {any} */ (h('dm-input', { type: 'range', min: '0', max: '10', step: '0.5', 'aria-label': t('model.apart'), title: t('model.apart.tip'), disabled: s.levels ? null : '', 'data-model-apart': '' }));
        range.value = String(s.apart);
        range.addEventListener('input', () => { s.apart = Number(range.value) || 0; say(); applyApart(false); });
        range.addEventListener('change', () => { s.apart = Number(range.value) || 0; say(); applyApart(true); });
        say();
        return h('div', { class: 'dm-stack-xs' }, h('div', { class: 'dm-row', 'data-tip': t('model.apart.tip') }, h('strong', { class: 'dm-small', text: t('model.apart') }), value), range);
      }
      /** The marked elements drawn away from their common centre: those marked when the slider leaves nought, until it is back there. */
      function spreadPart() {
        const value = h('span', { class: 'dm-small', 'data-model-spread-value': '' }); const few = h('p', { class: 'dm-help dm-small', role: 'status', 'data-model-spread-few': '', text: t('model.spread.few') });
        const say = () => { value.textContent = s.spread.by ? t('model.spread.value', { n: s.spread.ids.length, by: i18n.formatNumber(s.spread.by) }) : t('model.apart.together'); few.hidden = !s.spread.few; };
        const range = /** @type {any} */ (h('dm-input', { type: 'range', min: '0', max: String(SPREAD), step: '0.1', 'aria-label': t('model.spread'), title: t('model.spread.tip'), 'data-model-spread': '' }));
        range.value = String(s.spread.by);
        const take = (fit) => {
          const hd = view.handle(); const by = Number(range.value) || 0;
          if (by && !s.spread.ids.length && hd) s.spread.ids = hd.marked();
          s.spread.few = by > 0 && s.spread.ids.length < 2;
          if (!by || s.spread.few) { s.spread.ids = []; s.spread.by = 0; range.value = '0'; } else s.spread.by = by;
          say(); applyApart(fit);
        };
        range.addEventListener('input', () => take(false));
        range.addEventListener('change', () => take('spread'));
        say();
        return h('div', { class: 'dm-stack-xs' }, h('div', { class: 'dm-row', 'data-tip': t('model.spread.tip') }, h('strong', { class: 'dm-small', text: t('model.spread') }), value), range, few);
      }
      // ---- the same from three sides (P-431, viz/model-sides) ------------------------------------------------
      /** @type {HTMLElement|null} */ let sidesEl = null;
      function drawSides() {
        if (sidesEl) { sidesEl.remove(); sidesEl = null; }
        const hd = view.handle(); if (!hd) return;
        if (!s.sides) { hd.setSides(null); return; }
        const list = SIDES.map((name) => ({ name, canvas: /** @type {HTMLCanvasElement} */ (h('canvas', { 'aria-hidden': 'true' })) }));
        sidesEl = h('div', { class: 'dm-model-sides', role: 'group', 'aria-label': t('model.sides'), 'data-model-sides-shown': '' }, ...list.map((x) => h('button', { type: 'button', class: 'dm-model-side', 'data-model-side': x.name, 'data-tip': t(`model.view.${x.name}.hint`), 'aria-label': t(`model.view.${x.name}.hint`),
          onClick: () => { const now = view.handle(); if (now) now.standardView(x.name); } }, x.canvas, h('span', { text: t('model.view.' + x.name) }))));
        /** @type {HTMLElement} */ (hd.renderer.domElement.parentElement).appendChild(sidesEl);
        hd.setSides(list);
      }
      function sidesPart() {
        const sw = /** @type {any} */ (h('dm-switch', { label: t('model.sides'), title: t('model.sides.tip'), 'data-model-sides': '' }));
        sw.checked = s.sides;
        sw.addEventListener('change', () => { s.sides = !!sw.checked; drawSides(); });
        return sw;
      }
      function render() { replace(el, looksPart(), sidesPart(), sunPart(), apartPart(), spreadPart()); }

      // ---- Sparade vyer (P-357) ------------------------------------------------------------------------------
      const fail = (err) => { s.error = String((err && err.message) || err); D.log('model-scene', err); renderViews(); };
      async function readViews() {
        const ds = view.model(); if (!ds) return;
        const meta = (await datasets.ensureOpen(ds.id)).meta;
        if (view.model() !== ds) return;
        s.views = Array.isArray(meta.savedViews) ? meta.savedViews : [];
        renderViews();
        // A view kept a moment ago in another model may still wait to be written (P-2568).
        await datasets.flushSaves().catch((err) => D.log('model-scene', err)); if (view.model() !== ds) return;
        const others = (await datasets.list()).filter((d) => d.id !== ds.id && Array.isArray(d.savedViews) && d.savedViews.length);
        if (view.model() !== ds) return;
        s.others = others.flatMap((d) => d.savedViews.map((v) => ({ model: d.name, view: v })));
        if (s.others.length) renderViews();
      }
      /** Keeps the views with the model: a viewing aid, so no new version and no new drawing. @param {any[]} views */
      async function writeViews(views) {
        const ds = view.model(); if (!ds) return;
        await datasets.updateMeta(ds.id, { savedViews: views }, { quiet: true, later: true });
        s.views = views; s.error = ''; renderViews(); view.saved();
      }
      /** The view that shows, as it is kept, but without a name. */
      function viewShown() {
        const got = view.view(); if (!got) return null;
        return { viewpoint: bcfXml.viewpointOfView(got.view), hidden: got.hidden, colorBy: got.colorBy, looks: Object.assign({}, looks), sun: s.sun.on ? { day: s.sun.day, minutes: s.sun.minutes } : null, apart: s.apart };
      }
      async function addView() {
        const ds = view.model(); const got = viewShown(); if (!got) return;
        const seen = await view.seen(); if (view.model() !== ds) return;
        const name = s.name.trim() || t('model.views.default', { n: s.views.length + 1 });
        const kept = Object.assign({ name, savedAt: new Date().toISOString() }, got, seen);
        s.name = ''; s.gone = '';
        await writeViews(s.views.filter((v) => v.name !== name).concat([kept]));
      }
      /** The view that shows kept under a name of its own (the film between views, P-2445); gives the name. @returns {Promise<string>} */
      async function keep() {
        const ds = view.model(); const got = viewShown(); if (!ds || !got) throw new Error(t('viewfilm.no3d'));
        const seen = await view.seen();
        const meta = (await datasets.ensureOpen(ds.id)).meta; const had = Array.isArray(meta.savedViews) ? meta.savedViews : [];
        let n = had.length + 1; while (had.some((v) => v.name === t('model.views.default', { n }))) n++;
        const name = t('model.views.default', { n }); await writeViews(had.concat([Object.assign({ name, savedAt: new Date().toISOString() }, got, seen)]));
        return name;
      }
      /**
       * A link to a view on the clipboard (P-431): one kept by name, or the one that shows with its filter or the elements shown alone.
       * @param {any} [kept]
       */
      async function copyLink(kept) {
        const ds = view.model(); const v = kept || viewShown(); if (!ds || !v) return;
        const hidden = view.files().filter((f) => (v.hidden || []).includes(f.id)).map((f) => f.slot); let many = false;
        const text = (async () => { const more = kept ? D.require('data/view-link').ofKept(kept) : await view.shared(); many = !!more.many; return deepLink.linkOf(ds, { view: Object.assign({}, v, more, { hidden, only: many ? [] : more.only, away: many ? [] : more.away }) }); })();
        await files.copyText(text);
        overlays.toast.show(t(many ? 'model.views.link.many' : 'model.views.link.copied'), { kind: many ? 'warn' : 'ok' });
      }
      /** A view of another model as a template (P-433): its colours, picture, sun and storeys apart, with this model's camera, section and files. */
      function lookSelect() {
        if (!s.others.length) return null;
        const sel = /** @type {any} */ (h('dm-select', { label: t('model.views.look'), title: t('model.views.look.tip'), 'data-model-views-look': '' }));
        sel.options = [{ value: '', label: t('model.views.look.pick') }].concat(s.others.map((x, i) => ({ value: String(i), label: `${x.view.name} (${x.model})` })));
        sel.value = '';
        sel.addEventListener('change', () => {
          const from = s.others[Number(sel.value)];
          if (sel.value === '' || !from) return;
          const v = from.view;
          view.showView({ colorBy: v.colorBy, looks: v.looks || Object.assign({}, looks), sun: v.sun, apart: v.apart }).catch(fail);
        });
        return sel;
      }
      function renderViews() {
        const name = /** @type {any} */ (h('dm-input', { label: t('model.views.name'), value: s.name, inline: '', title: t('model.views.name.tip'), 'data-model-views-name': '' }));
        name.addEventListener('input', () => { s.name = String(name.value || ''); });
        replace(viewsEl, s.views.length ? h('ul', { class: 'dm-stack-xs' }, ...s.views.map((v) => h('li', { class: 'dm-row' },
          basic.button({ label: v.name, icon: 'eye', size: 'sm', variant: 'ghost', title: t('model.views.show.tip', { day: v.savedAt ? i18n.formatDateTime(v.savedAt) : '' }), 'data-model-saved-view': v.name, onClick: () => { view.showView(v).catch(fail); } }),
          basic.button({ icon: 'link', size: 'sm', variant: 'ghost', label: t('model.views.link.of', { name: v.name }), 'icon-only': '', 'data-model-saved-view-link': v.name, onClick: () => { copyLink(v).catch(fail); } }),
          basic.button({ icon: 'x', size: 'sm', variant: 'ghost', label: t('model.views.remove', { name: v.name }), 'icon-only': '', 'data-model-saved-view-remove': v.name, onClick: () => { writeViews(s.views.filter((x) => x !== v)).catch(fail); } }))))
          : h('p', { class: 'dm-help dm-small', text: t('model.views.none') }),
        name, h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('model.views.add'), icon: 'plus', size: 'sm', title: t('model.views.add.tip'), 'data-model-views-add': '', onClick: () => { addView().catch(fail); } }),
          basic.button({ label: t('model.views.link'), icon: 'link', size: 'sm', variant: 'ghost', title: t('model.views.link.tip'), 'data-model-views-link': '', onClick: () => { copyLink().catch(fail); } }),
          s.views.filter((v) => v.viewpoint).length > 1 ? basic.button({ label: t('viewfilm.title'), icon: 'video', size: 'sm', variant: 'ghost', title: t('viewfilm.tip'), 'data-model-views-film': '', onClick: view.film }) : null),
        lookSelect(), s.gone ? h('p', { class: 'dm-warn dm-small', role: 'status', 'data-model-views-gone': '', text: s.gone }) : null, s.error ? h('p', { class: 'dm-error dm-small', text: s.error }) : null);
      }

      // ---- walking and flying (P-439) ------------------------------------------------------------------------
      let walls = true; /** @type {HTMLElement|null} */ let pad = null; /** The drawing whose doors are read. @type {any} */ let doorsOf = null;
      /** The buttons over the view while it is walked or flown in; none while it turns. @param {string} mode */
      function drawPad(mode) {
        if (pad) { pad.remove(); pad = null; }
        const hd = view.handle();
        if (!hd || mode === 'orbit') return;
        pad = h('div', { class: 'dm-model-pad', role: 'group', 'aria-label': t('model.nav'), 'data-model-pad': mode }, ...PAD.filter(([k]) => mode === 'fly' || (k !== 'e' && k !== 'q')).map(([key, icon, place]) => {
          const b = basic.button({ icon, label: t('model.pad.' + place), 'icon-only': '', 'data-model-pad-key': key });
          b.classList.add('dm-model-pad-' + place);
          const hold = (on) => (ev) => { if (on) { ev.preventDefault(); try { b.setPointerCapture(ev.pointerId); } catch (_err) { /* a pointer of a test */ } } hd.press(key, on); };
          b.addEventListener('pointerdown', hold(true));
          for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, hold(false));
          // From the keyboard, or a click without a pointer: a short step.
          b.addEventListener('click', (ev) => { if (ev.detail === 0) { hd.press(key, true); setTimeout(() => hd.press(key, false), 250); } });
          b.addEventListener('contextmenu', (ev) => ev.preventDefault());
          return b;
        }));
        /** @type {HTMLElement} */ (hd.renderer.domElement.parentElement).appendChild(pad);
      }
      /** The doors of the model and its linked files, which a walk passes; read once for a drawing. */
      async function readDoors(hd) {
        if (doorsOf === hd) return;
        doorsOf = hd;
        const ids = []; const files = view.files();
        for (const f of files.length ? files : [{ slot: 0, id: view.model().id }]) {
          const res = await (await datasets.ensureOpen(f.id)).engine.exec(`select id from data where typ in (${PASSED.map((x) => `'${x}'`).join(', ')})`);
          for (const r of res[0] ? res[0].values : []) ids.push(f.slot ? view.idOf(f.slot, Number(r[0])) : Number(r[0]));
        }
        if (view.handle() === hd) hd.setPassable(ids);
      }
      /** The way the view moves has changed. @param {string} mode orbit, walk or fly */
      function moving(mode) {
        drawPad(mode);
        const hd = view.handle();
        if (hd && mode === 'walk') { hd.solidWalls(walls); readDoors(hd).catch((err) => D.log('model-scene', err)); }
      }

      return {
        moving, keep,
        /** Whether walls stop a walk, asked and chosen. @param {boolean} [next] */
        walls(next) { if (typeof next === 'boolean') { walls = next; const hd = view.handle(); if (hd) hd.solidWalls(next); } return walls; },
        state: s,
        /** The panels to show in the inspector: [id, heading's key, element]. @returns {Array<[string, string, HTMLElement]>} */
        panels() {
          /** @type {Array<[string, string, HTMLElement]>} */ const out = [];
          if (s.open) out.push(['scene', 'model.scene.title', el]);
          if (s.viewsOpen) out.push(['views', 'model.views.title', viewsEl]);
          return out;
        },
        bar,
        toggle() { s.open = !s.open; drawBar(); if (s.open) { render(); readPlace().catch(fail); if (view.handle()) readLevels(view.handle()).catch(fail); } view.render(); },
        toggleViews() { s.viewsOpen = !s.viewsOpen; s.error = ''; if (s.viewsOpen) { renderViews(); readViews().catch(fail); } view.render(); },
        /** What a view shown was kept with that the model has not got any more; empty when it has all of it. @param {string} text */
        gone(text) { if (s.gone === text) return; s.gone = text; renderViews(); },
        /** What a view kept by name says of the picture; one kept without it changes nothing. @param {any} v */
        show(v) {
          if (!v || !v.looks) return;
          for (const k of LOOKS) if (typeof v.looks[k] === 'boolean') looks[k] = v.looks[k];
          const hd = view.handle(); if (hd) hd.setLooks(looks);
          s.sun.on = !!v.sun;
          if (v.sun) { s.sun.day = String(v.sun.day); s.sun.minutes = Number(v.sun.minutes) || 0; }
          if (s.sun.on && s.sun.place === undefined) readPlace().catch(fail); else applySun();
          s.apart = Math.max(0, Math.min(10, Number(v.apart) || 0)); s.spread = { by: 0, ids: [], few: false };
          if (hd && s.apart) readLevels(hd).then(() => applyApart(false)).catch(fail); else applyApart(false);
          if (s.open) render();
        },
        /** A tool has put the storeys together: it works where the file has the elements. */
        together() { if (!s.apart && !s.spread.by) return; s.apart = 0; s.spread = { by: 0, ids: [], few: false }; drawBar(); if (s.open) render(); view.moved(); },
        /** A new drawing takes the choices. @param {any} hd */
        attach(hd) { hd.setLooks(s.looks); if (s.spread.by) { s.spread = { by: 0, ids: [], few: false }; drawBar(); if (s.open) render(); } if (s.sides) drawSides(); if (s.sun.on) applySun(); if (s.open || s.apart) readLevels(hd).then(() => { if (s.apart) applyApart(false); }).catch(fail); },
        /** The model as it is written now: once it changes, it may have been placed on the map or turned. @param {string} at when it was written */
        written(at) {
          const was = s.at; s.at = at; if (was === at || s.sun.place === undefined) return;
          if (s.open || s.sun.on) readPlace(true).catch(fail); else s.sun.place = undefined;
        },
        /** Another model: its panels closed. */
        reset() { s.sides = false; if (sidesEl) { sidesEl.remove(); sidesEl = null; } s.spread = { by: 0, ids: [], few: false }; s.apart = 0; drawBar(); s.open = false; s.viewsOpen = false; s.views = []; s.gone = ''; s.others = []; s.name = ''; s.error = ''; s.sun.on = false; s.sun.path = false; s.sun.place = undefined; s.levels = null; s.levelsFor = null; },
      };
    }
    return { create, looks };
  });
})();
