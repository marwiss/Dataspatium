// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Åk längs linje (P-1946): the 3D view's camera rides along an IfcAlignment at a speed, an eye height, beside the line and either way
 * (viz/line-drive), from a strip under the view. The station stands over the picture, and the ride can be recorded (film-form).
 * It reads the model only. A press in the view stops the ride, and nothing moves by itself when the person wants less motion.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/line-drive-view', ['ui/base', 'ui/basic', 'data/alignment', 'data/ifc-step', 'viz/line-drive', 'ui/bearbeta/film-form'], (base, basic, alignment, ifcStep, drive, filmForm) => {
    const { h, t, i18n, replace } = base;
    /** Pictures a second in a film of the ride, and how far the step buttons go (m). */
    const RATE = 10; const STEP = 10;
    const LIMITS = /** @type {Record<string, [number, number]>} */ ({ speed: [1, 400], eye: [0.1, 50], beside: [0, 100] });
    /**
     * @param {{name: () => string, view: () => any, over: () => HTMLElement|null, drawn: () => Promise<any>, onClose: () => void}} o
     *   view: the 3D drawing (viz/model-draw), null when 3D is not shown; over: what the station is written over
     */
    function create(o) {
      const s = { gone: false, key: /** @type {any} */ (null), reading: true, error: '', lines: /** @type {Array<{name: string, line: any}>} */ ([]), chosen: 0, speed: 50, eye: 1.1, side: 'middle', beside: 2, back: false, film: false, unfolded: false };
      const el = h('section', { class: 'dm-model-strip', 'aria-label': t('linedrive.title'), 'data-linedrive': '' });
      const headEl = h('div', { class: 'dm-model-strip-head' }); const bodyEl = h('div', { class: 'dm-line-drive' }); const filmEl = h('div', { class: 'dm-line-drive', hidden: true });
      const signEl = h('div', { class: 'dm-line-drive-at', 'aria-hidden': 'true', 'data-linedrive-over': '' }); const saidEl = h('span', { class: 'dm-small', 'data-linedrive-at': '' });
      const noteEl = h('p', { class: 'dm-help dm-small', role: 'status', 'data-linedrive-note': '' });
      let slider = /** @type {any} */ (null); let playEl = /** @type {any} */ (null); let form = /** @type {any} */ (null); let held = /** @type {HTMLElement|null} */ (null);
      el.append(headEl, bodyEl, filmEl);
      const line = () => (s.lines[s.chosen] ? s.lines[s.chosen].line : null);
      /** The offset as IFC has it, plus to the left of the line; the side is chosen as the one who rides sees it. */
      const left = () => (s.side === 'middle' ? 0 : s.beside * (s.side === 'left' ? 1 : -1) * (s.back ? -1 : 1));
      const metres = (v, n = 1) => i18n.formatNumber(v, { maximumFractionDigits: n });
      const player = drive.create({ length: () => (line() ? line().length : 0), speed: () => s.speed / 3.6, back: () => s.back, onMove: place, onStop: () => shown() });
      const words = (pose) => t('linedrive.at', { station: alignment.stationText(Math.round(pose.station * 10) / 10, (v) => i18n.formatNumber(v)), d: metres(pose.d) });
      /** The camera and the station at a distance; false when 3D is not shown. @param {number} d */
      function place(d) {
        const pose = line() ? drive.poseOf(line(), d, { eye: s.eye, left: left(), back: s.back }) : null; const view = o.view();
        if (!pose) return false;
        const text = words(pose); saidEl.textContent = text; signEl.textContent = text;
        if (slider && Number(slider.value) !== pose.d) slider.value = String(pose.d);
        if (!view) { player.pause(); signEl.remove(); note(); return false; }
        const over = o.over(); if (over && signEl.parentElement !== over) over.appendChild(signEl);
        const canvas = over && /** @type {HTMLElement|null} */ (over.querySelector('.dm-model-canvas'));
        if (canvas && canvas !== held) { if (held) held.removeEventListener('pointerdown', player.pause); held = canvas; held.addEventListener('pointerdown', player.pause); }
        view.lookFrom(pose.eye, pose.look);
        el.setAttribute('data-at', String(Math.round(pose.d * 1000) / 1000));
        return true;
      }
      const again = () => { place(player.at()); };
      /** What the person needs to know now: no 3D, no motion, or a line without heights. */
      function note() {
        const x = line();
        noteEl.textContent = !x ? '' : [!o.view() ? t('linedrive.no3d') : '', drive.calm() ? t('linedrive.calm') : '', x.profile.length ? '' : t('linedrive.flat')].filter(Boolean).join(' ');
        noteEl.hidden = !noteEl.textContent;
      }
      /** The play button as it is now. */
      function shown() {
        if (s.gone || !playEl) return;
        const on = player.playing(); const key = on ? 'linedrive.pause' : 'linedrive.play';
        playEl.setAttribute('label', t(key)); playEl.setAttribute('icon', on ? 'square' : 'play'); playEl.setAttribute('title', t(key + '.tip')); el.toggleAttribute('data-playing', on);
      }
      function play() {
        if (player.playing()) { player.pause(); return; }
        if (!place(player.at())) return;
        player.play(); note(); shown();
      }
      const icon = (key, name, attr, onClick, more) => basic.button(Object.assign({ label: t(key), icon: name, 'icon-only': true, size: 'sm', variant: 'ghost', title: t(key + '.tip'), [attr]: '', onClick }, more || {}));
      function toggleFilm() {
        s.film = !s.film;
        if (form) { form.destroy(); form = null; }
        filmEl.hidden = !s.film;
        if (s.film) {
          let kept = 0;
          form = filmForm.create({ span: () => null, frame, before: () => { player.pause(); kept = player.at(); }, after: () => player.goTo(kept), name: () => t('linedrive.film.name', { name: o.name(), line: s.lines[s.chosen].name }),
            ride: { rate: RATE, steps: (most) => drive.filmOf(line().length, s.speed / 3.6, { back: s.back, rate: RATE, most }) } });
          replace(filmEl, form.el);
        }
        s.unfolded = false; render();
      }
      /** A place along the line drawn, with its picture and words, for the film. @param {number} d */
      async function frame(d) {
        await o.drawn(); player.goTo(d);
        const view = o.view(); if (!view) throw new Error(t('linedrive.no3d'));
        return { image: view.still(), text: [s.lines[s.chosen].name, saidEl.textContent].join(' · '), name: String(Math.round(d)).padStart(6, '0') };
      }
      function head() {
        if (s.gone) return;
        const x = line();
        playEl = null; slider = null;
        const lines = s.lines.length > 1 ? basic.select('', s.lines.map((y, i) => ({ value: String(i), label: y.name })), String(s.chosen), (v) => { player.pause(); s.chosen = Number(v); if (s.film) toggleFilm(); render(); player.goTo(player.start()); }, { inline: '', 'aria-label': t('linedrive.line'), 'data-linedrive-line': '' }) : x ? h('span', { class: 'dm-muted', text: s.lines[0].name }) : null;
        if (x) {
          slider = h('dm-input', { type: 'range', min: '0', max: String(x.length), step: 'any', 'aria-label': t('linedrive.slider'), value: String(player.at()), 'data-linedrive-slider': '' });
          slider.addEventListener('input', () => { player.pause(); player.goTo(Number(slider.value)); });
          playEl = icon('linedrive.play', 'play', 'data-linedrive-play', play);
        }
        replace(headEl, h('div', { class: 'dm-row-wrap' }, h('strong', { text: t('linedrive.title') }), lines,
          h('span', { class: 'dm-model-strip-end' }, x ? basic.button({ label: t('linedrive.film'), icon: 'video', size: 'sm', variant: 'ghost', title: t('linedrive.film.tip'), pressed: String(s.film), 'data-linedrive-film': '', onClick: toggleFilm }) : null),
          icon('linedrive.close', 'x', 'data-linedrive-close', o.onClose, { 'data-strip-close': '' })),
        x ? h('div', { class: 'dm-model-strip-time' }, icon('linedrive.previous', 'chevron-left', 'data-linedrive-previous', () => { player.pause(); player.goTo(player.at() - STEP); }), playEl,
          icon('linedrive.next', 'chevron-right', 'data-linedrive-next', () => { player.pause(); player.goTo(player.at() + STEP); }), slider, saidEl) : null);
        shown();
      }
      /** @param {'speed'|'eye'|'beside'} key */
      function number(key) {
        const [min, max] = LIMITS[key]; const input = /** @type {any} */ (h('dm-input', { label: t('linedrive.' + key), type: 'number', min: String(min), max: String(max), step: key === 'speed' ? '5' : '0.1', value: String(s[key]), inline: '', title: t('linedrive.' + key + '.tip'), 'data-linedrive-field': key }));
        input.addEventListener('change', () => { const v = Number(String(input.value).replace(',', '.')); if (String(input.value).trim() && Number.isFinite(v)) s[key] = Math.max(min, Math.min(max, v)); input.value = String(s[key]); again(); });
        return input;
      }
      function render() {
        if (s.gone) return;
        head();
        if (!line()) { replace(bodyEl, s.reading ? h('dm-progress', { indeterminate: true, label: t('linedrive.reading') }) : h('p', { class: s.error ? 'dm-error dm-small' : 'dm-help dm-small', role: s.error ? 'alert' : null, 'data-linedrive-none': '', text: s.error || t('linedrive.none') })); return; }
        const pick = (key, values, value, set) => basic.select(t('linedrive.' + key), values.map((v) => ({ value: v, label: t('linedrive.' + key + '.' + v) })), value, set, { inline: '', title: t('linedrive.' + key + '.tip'), 'data-linedrive-field': key });
        const row = h('div', { class: 'dm-row-wrap' }, number('speed'), number('eye'),
          pick('side', ['middle', 'right', 'left'], s.side, (v) => { s.side = v; render(); again(); }), s.side === 'middle' ? null : number('beside'),
          pick('way', ['on', 'back'], s.back ? 'back' : 'on', (v) => { s.back = v === 'back'; const d = player.at(); if (d === player.end()) player.goTo(player.start()); else again(); }));
        // While the film is made the ride's choices are folded under their own words, so that the view is seen (G693).
        if (s.film) {
          const fold = h('dm-collapsible', { heading: [`${metres(s.speed)} km/h`, `${metres(s.eye)} m`, t('linedrive.side.' + s.side), t('linedrive.way.' + (s.back ? 'back' : 'on'))].join(' · '), tip: t('linedrive.choices.tip'), closed: s.unfolded ? null : '', 'data-linedrive-choices': '' }, row);
          fold.addEventListener('dm-toggle', (ev) => { s.unfolded = !!(/** @type {any} */ (ev).detail || {}).open; });
          replace(bodyEl, fold, noteEl);
        } else replace(bodyEl, row, noteEl);
        note();
      }
      /** The lines of the file shown, read when it is another one. @param {any} key @param {() => Promise<Uint8Array|null>} bytes */
      async function show(key, bytes) {
        if (s.key === key) return;
        s.key = key; s.error = '';
        try {
          const file = await bytes(); const got = file ? await ifcStep.details('alignments', `drive:${typeof key === 'string' ? key : ifcStep.newGlobalId()}`, async () => file.slice()) : { alignments: [] };
          if (s.gone || s.key !== key) return;
          const was = s.lines[s.chosen] ? s.lines[s.chosen].name : ''; const first = !s.lines.length;
          s.lines = got.alignments.map((a, i) => ({ name: a.name || t('linedrive.unnamed', { n: i + 1 }), line: alignment.lineOf(a) })).filter((x) => x.line && x.line.length > 0);
          s.chosen = Math.max(0, s.lines.findIndex((x) => x.name === was)); s.reading = false; render();
          if (!line()) return;
          await o.drawn(); if (s.gone || s.key !== key) return;
          player.goTo(first ? player.start() : player.at()); note();
        } catch (err) { if (s.gone || s.key !== key) return; s.reading = false; s.lines = []; s.error = String((err && err.message) || err); D.log('line-drive', err); render(); }
      }
      render();
      return { el, show, state: s, player, play, form: () => form, sync: () => { if (!s.gone && line()) { if (!o.view()) player.pause(); note(); if (!o.view()) signEl.remove(); } },
        destroy: () => { s.gone = true; player.pause(); if (form) form.destroy(); if (held) held.removeEventListener('pointerdown', player.pause); signEl.remove(); el.remove(); } };
    }
    return { create };
  });
})();
