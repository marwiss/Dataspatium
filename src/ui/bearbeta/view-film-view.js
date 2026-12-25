// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Film mellan vyer (P-2445): the 3D view's camera goes smoothly between the model's saved views (viz/view-film), from a strip under
 * the view: which views, their order, how long each stands and how long the way to the next takes; looked at first, then recorded
 * (film-form). What a view has beside its camera (section, files, colours, sun) changes when it is reached, never on the way.
 * The choices are kept with the model (`_meta.viewFilm`, a viewing aid as the views themselves). Nothing moves before it is asked for.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/view-film-view', ['ui/base', 'ui/basic', 'data/datasets', 'viz/view-film', 'viz/line-drive', 'ui/bearbeta/film-form'], (base, basic, datasets, viewFilm, drive, filmForm) => {
    const { h, t, i18n, replace } = base;
    /** Seconds: what a view added has, and the most. */
    const USUAL = { hold: 2, travel: 4 }; const MOST = { hold: 60, travel: 120 };
    /**
     * @param {{name: () => string, datasetId: () => string, view: () => any, over: () => HTMLElement|null, drawn: () => Promise<any>, showView: (v: any) => Promise<any>, keep: () => Promise<string>, onClose: () => void}} o
     *   view: the 3D drawing (viz/model-draw), null when 3D is not shown; showView: a saved view shown whole; keep: the view that shows saved, gives its name
     */
    function create(o) {
      const s = { gone: false, key: /** @type {any} */ (null), reading: true, error: '', views: /** @type {any[]} */ ([]), rows: /** @type {Array<{name: string, hold: number, travel: number}>} */ ([]), film: false, unfolded: false };
      const el = h('section', { class: 'dm-model-strip', 'aria-label': t('viewfilm.title'), 'data-viewfilm': '' });
      const headEl = h('div', { class: 'dm-model-strip-head' }); const bodyEl = h('div', { class: 'dm-line-drive dm-stack-xs' }); const filmEl = h('div', { class: 'dm-line-drive', hidden: true });
      const saidEl = h('span', { class: 'dm-small', 'data-viewfilm-at': '' }); const noteEl = h('p', { class: 'dm-help dm-small', role: 'status', 'data-viewfilm-note': '' });
      let slider = /** @type {any} */ (null); let playEl = /** @type {any} */ (null); let form = /** @type {any} */ (null); let held = /** @type {HTMLElement|null} */ (null);
      let times = viewFilm.timeline([]); let ways = /** @type {any[]} */ ([]);
      /** What the 3D view has now: the view whose section, files and colours it has, whether it stands at it, and the camera on its way. */
      const now = { shown: -1, stands: false, pose: /** @type {any} */ (null) };
      let want = /** @type {number|null} */ (null); let running = /** @type {Promise<void>|null} */ (null); let adding = false;
      el.append(headEl, bodyEl, filmEl);
      const viewOf = (row) => s.views.find((v) => v.name === row.name); const seconds = (v) => i18n.formatNumber(v, { maximumFractionDigits: 1 });
      const can = () => s.rows.length > 1 && times.length > 0;
      // A film that was asked for plays also where less motion is wished for: it never starts by itself.
      const player = drive.create({ length: () => times.length, speed: () => (running ? 0 : 1), back: () => false, calm: () => false, onMove: (d) => { void place(d); }, onStop: () => shown() });
      /** The times and the ways between, when the rows or the views are others. */
      function plan() {
        times = viewFilm.timeline(s.rows); now.shown = -1; now.stands = false; now.pose = null;
        const view = o.view(); const box = view ? view.boundsIfc(null) : null; const cams = s.rows.map((r) => viewFilm.cameraOf(viewOf(r).viewpoint, box));
        ways = cams.slice(1).map((c, i) => viewFilm.between(cams[i], c));
        if (!view) ways = [];
      }
      function say(d) {
        const p = times.at(d); const row = s.rows[p.i]; if (!row) { saidEl.textContent = ''; return ''; }
        const where = p.u ? t('viewfilm.between', { from: row.name, to: s.rows[p.i + 1].name }) : row.name;
        saidEl.textContent = t('viewfilm.at', { view: where, d: seconds(d), of: seconds(times.length) });
        if (slider && Number(slider.value) !== d) slider.value = String(d);
        el.setAttribute('data-at', String(Math.round(d * 1000) / 1000));
        return p.u ? '' : row.name;
      }
      /** The view as it is at a time; the last time asked for wins while a view is being shown. @param {number} d @returns {Promise<void>} */
      function place(d) {
        say(d); want = d;
        if (!running) running = (async () => { while (want !== null && !s.gone) { const x = want; want = null; await put(x); } })().catch((err) => { want = null; s.error = String((err && err.message) || err); D.log('view-film', err); player.pause(); note(); }).finally(() => { running = null; });
        return running;
      }
      /** @param {number} d */
      async function put(d) {
        const view = o.view(); if (!view || !s.rows.length) { player.pause(); note(); return; }
        if (!ways.length && s.rows.length > 1) plan();
        listen();
        const p = times.at(d);
        if (now.shown !== p.i) { await o.showView(viewOf(s.rows[p.i])); if (s.gone) return; now.shown = p.i; now.stands = true; now.pose = null; }
        const drawn = o.view(); if (!drawn) return;
        if (p.u) { now.pose = ways[p.i](p.u); now.stands = false; look(drawn, now.pose); } else if (!now.stands) { drawn.setViewpoint(viewOf(s.rows[p.i]).viewpoint); now.stands = true; now.pose = null; }
        el.setAttribute('data-shown', s.rows[p.i].name);
      }
      const look = (view, pose) => view.lookFrom(pose.at, pose.dir, { ahead: pose.ahead, fov: pose.fov, height: pose.height, near: pose.near });
      /** The person takes over: the film stands, and the camera gets a usual angle if it had a very narrow one. */
      function take() {
        player.pause(); want = null; const view = o.view();
        if (now.pose && view) { const wide = viewFilm.widened(now.pose); if (wide !== now.pose) look(view, wide); }
        now.pose = null; now.stands = false; now.shown = -1;
      }
      /** A press in the view stops the film. */
      function listen() {
        const over = o.over(); const canvas = over && /** @type {HTMLElement|null} */ (over.querySelector('.dm-model-canvas'));
        if (canvas && canvas !== held) { if (held) held.removeEventListener('pointerdown', take); held = canvas; held.addEventListener('pointerdown', take); }
      }
      function note() {
        noteEl.textContent = [o.view() ? '' : t('viewfilm.no3d'), s.rows.length < 2 ? t('viewfilm.few') : t('viewfilm.walls')].filter(Boolean).join(' ');
        errorEl.textContent = s.error; errorEl.hidden = !s.error;
      }
      const errorEl = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: true, 'data-viewfilm-error': '' });
      /** The play button as it is now. */
      function shown() {
        if (s.gone || !playEl) return;
        const on = player.playing(); const key = on ? 'viewfilm.pause' : 'viewfilm.play';
        playEl.setAttribute('label', t(key)); playEl.setAttribute('icon', on ? 'square' : 'play'); playEl.setAttribute('title', t(key + '.tip')); el.toggleAttribute('data-playing', on);
      }
      function play() {
        if (player.playing()) { player.pause(); return; }
        s.error = ''; note(); if (!o.view() || !can()) return;
        now.shown = -1; player.play(); shown();
      }
      const icon = (key, name, attr, onClick, more) => basic.button(Object.assign({ label: t(key), icon: name, 'icon-only': true, size: 'sm', variant: 'ghost', title: t(key + '.tip'), [attr]: '', onClick }, more || {}));
      function closeFilm() { s.film = false; s.unfolded = false; if (form) { form.destroy(); form = null; } filmEl.hidden = true; }
      function toggleFilm() {
        if (s.film) { closeFilm(); render(); return; }
        s.film = true; filmEl.hidden = false; let kept = 0;
        const rate = () => viewFilm.rateOf(times.length, D.require('viz/film').LIMITS.frames); // the form has loaded it when it asks
        form = filmForm.create({ span: () => null, frame, before: () => { player.pause(); kept = player.at(); now.shown = -1; }, after: () => player.goTo(kept), name: () => t('viewfilm.film.name', { name: o.name() }),
          ride: { get rate() { return rate(); }, tip: 'viewfilm.film.record.tip', faster: 'viewfilm.film.faster', steps: (most) => drive.filmOf(times.length, 1, { rate: rate(), most }) } });
        replace(filmEl, form.el); render();
      }
      /** The film at a time, with its picture and words. @param {number} d */
      async function frame(d) {
        await o.drawn(); s.error = ''; player.goTo(d); await running;
        const view = o.view(); if (!view) throw new Error(t('viewfilm.no3d'));
        if (s.error) throw new Error(s.error);
        return { image: view.still(), text: say(d), name: d.toFixed(2).padStart(6, '0').replace('.', '_') };
      }
      /** Other rows: kept with the model, and the film begins anew from them. @param {typeof s.rows} rows @param {number} [at] the row to stand at */
      function change(rows, at) {
        player.pause(); const d = player.at(); const showing = now.shown >= 0; s.rows = rows; plan(); closeForNew();
        // Before anything has been looked at, a time changed does not move the camera.
        if (typeof at === 'number' || showing) player.goTo(typeof at === 'number' ? times.starts[at] || 0 : d); else say(d);
        render();
        datasets.updateMeta(o.datasetId(), { viewFilm: rows }, { quiet: true, later: true }).catch((err) => { s.error = String((err && err.message) || err); note(); });
      }
      /** A film made is of the rows as they were, so its form starts over. */
      function closeForNew() { if (s.film) { const open = s.unfolded; closeFilm(); if (can()) { toggleFilm(); s.unfolded = open; } } }
      const rowOf = (name, travel) => ({ name, hold: USUAL.hold, travel: typeof travel === 'number' ? travel : USUAL.travel });
      /** The view that shows is saved and put in where the film stands: between two views the time of the way is shared. */
      async function addHere() {
        try {
          const p = times.at(player.at()); const rows = s.rows.map((r) => Object.assign({}, r)); take(); s.error = ''; adding = true;
          if (!o.view()) throw new Error(t('viewfilm.no3d'));
          const name = await o.keep(); await read(); if (s.gone) return;
          const last = p.i >= rows.length - 1; const before = rows[p.i];
          const half = before && !last && p.u ? Math.round(before.travel * 5) / 10 : USUAL.travel; if (before && !last && p.u) before.travel = half;
          rows.splice(rows.length ? p.i + 1 : 0, 0, rowOf(name, half)); change(rows, rows.length > 1 ? p.i + 1 : 0);
        } catch (err) { s.error = String((err && err.message) || err); D.log('view-film', err); note(); } finally { adding = false; }
      }
      function head() {
        playEl = null; slider = null;
        if (can()) {
          slider = h('dm-input', { type: 'range', min: '0', max: String(times.length), step: 'any', 'aria-label': t('viewfilm.slider'), value: String(player.at()), 'data-viewfilm-slider': '' });
          slider.addEventListener('input', () => { player.pause(); player.goTo(Number(slider.value)); });
          playEl = icon('viewfilm.play', 'play', 'data-viewfilm-play', play);
        }
        const go = (by) => () => { player.pause(); const { i, u } = times.at(player.at()); player.goTo(times.starts[Math.max(0, Math.min(s.rows.length - 1, by < 0 && u ? i : i + by))]); };
        replace(headEl, h('div', { class: 'dm-row-wrap' }, h('strong', { text: t('viewfilm.title') }),
          h('span', { class: 'dm-model-strip-end' }, can() ? basic.button({ label: t('viewfilm.film'), icon: 'video', size: 'sm', variant: 'ghost', title: t('viewfilm.film.tip'), pressed: String(s.film), 'data-viewfilm-film': '', onClick: toggleFilm }) : null),
          icon('viewfilm.close', 'x', 'data-viewfilm-close', o.onClose, { 'data-strip-close': '' })),
        can() ? h('div', { class: 'dm-model-strip-time' }, icon('viewfilm.previous', 'chevron-left', 'data-viewfilm-previous', go(-1)), playEl, icon('viewfilm.next', 'chevron-right', 'data-viewfilm-next', go(1)), slider, saidEl) : null);
        shown();
      }
      /** @param {number} i @param {'hold'|'travel'} key */
      function number(i, key) {
        const row = s.rows[i]; const input = /** @type {any} */ (h('dm-input', { label: t('viewfilm.' + key), type: 'number', min: '0', max: String(MOST[key]), step: '0.5', value: String(row[key]), inline: '', title: t('viewfilm.' + key + '.tip'), 'data-viewfilm-field': key }));
        input.addEventListener('change', () => {
          const v = Number(String(input.value).replace(',', '.')); if (!String(input.value).trim() || !Number.isFinite(v)) { input.value = String(row[key]); return; }
          change(s.rows.map((r, k) => (k === i ? Object.assign({}, r, { [key]: Math.max(0, Math.min(MOST[key], v)) }) : r)));
        });
        return input;
      }
      function list() {
        const move = (i, by) => () => { const rows = s.rows.slice(); const [x] = rows.splice(i, 1); rows.splice(i + by, 0, x); change(rows, i + by); };
        const small = (key, name, row, attr, onClick, off) => basic.button({ label: t('viewfilm.' + key, { name: row.name }), icon: name, 'icon-only': '', size: 'sm', variant: 'ghost', title: t('viewfilm.' + key, { name: row.name }), [attr]: '', disabled: off ? '' : null, onClick });
        return h('ol', { class: 'dm-stack-xs dm-view-film-rows' }, ...s.rows.map((row, i) => h('li', { class: 'dm-row-wrap', 'data-viewfilm-row': row.name },
          basic.button({ label: `${i + 1}. ${row.name}`, icon: 'eye', size: 'sm', variant: 'ghost', title: t('viewfilm.go.tip'), 'data-viewfilm-go': '', onClick: () => { player.pause(); now.shown = -1; player.goTo(times.starts[i]); } }),
          number(i, 'hold'), i < s.rows.length - 1 ? number(i, 'travel') : null,
          h('span', { class: 'dm-model-strip-end' }, small('up', 'arrow-up', row, 'data-viewfilm-up', move(i, -1), i === 0), small('down', 'arrow-down', row, 'data-viewfilm-down', move(i, 1), i === s.rows.length - 1),
            small('remove', 'x', row, 'data-viewfilm-remove', () => change(s.rows.filter((_r, k) => k !== i), Math.max(0, Math.min(i, s.rows.length - 2))))))));
      }
      function render() {
        if (s.gone) return;
        head();
        if (s.reading) { replace(bodyEl, h('dm-progress', { indeterminate: true, label: t('viewfilm.reading') })); return; }
        const add = basic.select(t('viewfilm.add'), [{ value: '', label: t('viewfilm.add.pick') }].concat(s.views.map((v) => ({ value: v.name, label: v.name }))), '', (v) => { if (v) change(s.rows.concat([rowOf(v)]), s.rows.length); }, { inline: '', title: t('viewfilm.add.tip'), 'data-viewfilm-add': '' });
        const parts = [list(), h('div', { class: 'dm-row-wrap' }, s.views.length ? add : null, basic.button({ label: t('viewfilm.here'), icon: 'plus', size: 'sm', title: t('viewfilm.here.tip'), 'data-viewfilm-here': '', onClick: () => { void addHere(); } }))];
        // While the film is made the choices are folded under their own words, so that the view is seen, as for the ride along a line (G693).
        if (s.film) {
          const fold = h('dm-collapsible', { heading: t('viewfilm.sum', { n: s.rows.length, d: seconds(times.length) }), tip: t('viewfilm.sum.tip'), closed: s.unfolded ? null : '', 'data-viewfilm-choices': '' }, h('div', { class: 'dm-stack-xs' }, ...parts));
          fold.addEventListener('dm-toggle', (ev) => { s.unfolded = !!(/** @type {any} */ (ev).detail || {}).open; });
          replace(bodyEl, fold, noteEl, errorEl);
        } else replace(bodyEl, ...parts, noteEl, errorEl);
        note();
      }
      /** The views saved with the model, and the rows kept; without any kept every view with a camera, in the order they were saved. */
      async function read() {
        const meta = /** @type {any} */ ((await datasets.ensureOpen(o.datasetId())).meta); if (s.gone) return;
        s.views = (Array.isArray(meta.savedViews) ? meta.savedViews : []).filter((v) => v && viewFilm.cameraOf(v.viewpoint));
        const limit = (v, key) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(MOST[key], Number(v))) : USUAL[key]);
        s.rows = (Array.isArray(meta.viewFilm) ? meta.viewFilm : s.views).filter((r) => r && viewOf(r)).map((r) => ({ name: String(r.name), hold: limit(r.hold === undefined ? NaN : r.hold, 'hold'), travel: limit(r.travel === undefined ? NaN : r.travel, 'travel') }));
        s.reading = false; plan();
      }
      /** The views or the model are others. */
      async function again() {
        if (adding) return;
        try { player.pause(); await read(); if (s.gone) return; if (player.at() > times.length) say(0); closeForNew(); } catch (err) { s.reading = false; s.error = String((err && err.message) || err); D.log('view-film', err); }
        render(); say(Math.min(player.at(), times.length));
      }
      render();
      return { el, state: s, player, play, form: () => form, changed: again,
        /** @param {any} key */ async show(key) { if (s.key === key) return; s.key = key; await again(); },
        sync: () => { if (s.gone || s.reading) return; if (!o.view()) player.pause(); note(); },
        destroy: () => { take(); s.gone = true; if (form) form.destroy(); if (held) held.removeEventListener('pointerdown', take); el.remove(); } };
    }
    return { create };
  });
})();
