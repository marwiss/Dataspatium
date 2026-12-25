// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Passa in med punkter* of Foto i modellen (P-222, ui/kinds/photo-place): the person clicks a corner in the photo and the same corner
 * in the model beside it, and from three pairs the camera is fitted (data/photo-fit), anew for each pair more. The marks stand
 * numbered over both pictures, the model's where the corners are seen now, and what the points miss by is said, with the one that
 * agrees the least. The marks are aids: the issue keeps the camera, not them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/photo-fit', ['ui/base', 'ui/basic', 'data/photo-fit', 'data/photo-solve'], (base, basic, fitting, solver) => {
    const { h, t, i18n, replace } = base;
    /** From this share of the photo's width on, the points do not agree. */
    const LOOSE = 0.01;
    /**
     * @param {{photo: any, cam: () => any, view: () => any, apply: (placement: any) => void, begin: () => void, floorName?: () => string}} place photo: its size, lens
     *   and EXIF; cam: the placement now; view: the 3D view beside the photo, or null; apply: takes the camera fitted; begin: the pictures
     *   side by side; floorName: the storey whose floor the camera's height is counted from
     */
    function create(place) {
      const { photo } = place;
      const s = { on: false, pairs: /** @type {Array<{uv: number[], at: number[]}>} */ ([]), next: /** @type {number[]|null} */ (null), misses: /** @type {number[]} */ ([]), rms: 0, error: '', placed: 0 };
      const panel = h('div', { class: 'dm-stack-xs', 'data-photo-fit': '' });
      const onPhoto = h('div', { class: 'dm-photo-marks', 'data-photo-marks': 'photo' });
      const onModel = h('div', { class: 'dm-photo-marks', 'data-photo-marks': 'model' });
      const percent = (v) => i18n.formatNumber(v * 100, { maximumFractionDigits: 1 });

      /** A click in a picture as shares of its width and height, with the photo's lean taken off. */
      function shareOf(ev, layer, lean) {
        const b = /** @type {HTMLElement} */ (layer.parentElement).getBoundingClientRect(); const a = -(lean || 0) * Math.PI / 180;
        const x = ev.clientX - b.left - b.width / 2; const y = ev.clientY - b.top - b.height / 2;
        return [(x * Math.cos(a) - y * Math.sin(a)) / Math.max(1, b.width) + 0.5, (x * Math.sin(a) + y * Math.cos(a)) / Math.max(1, b.height) + 0.5];
      }
      const mark = (n, u, v, open) => h('span', { class: 'dm-photo-mark', 'data-photo-mark': String(n), 'data-open': open ? '' : null, style: { left: `${(u * 100).toFixed(2)}%`, top: `${(v * 100).toFixed(2)}%` }, text: String(n) });
      /** The marks over both pictures; the model's follow its camera. */
      function drawMarks() {
        onPhoto.hidden = onModel.hidden = !s.on;
        if (!s.on) return;
        const lean = Number(place.cam().roll) || 0; onPhoto.style.transform = lean ? `rotate(${lean.toFixed(2)}deg)` : '';
        replace(onPhoto, ...s.pairs.map((p, i) => mark(i + 1, p.uv[0], p.uv[1])), s.next ? mark(s.pairs.length + 1, s.next[0], s.next[1], true) : null);
        const hd = place.view(); const b = onModel.getBoundingClientRect(); if (!hd || !b.width) { replace(onModel); return; }
        replace(onModel, ...s.pairs.map((p, i) => { const [x, y] = hd.screenOf(p.at); return mark(i + 1, x / b.width, y / b.height); }));
      }
      function solve() {
        s.error = ''; s.misses = []; s.rms = 0;
        if (s.pairs.length < fitting.LEAST) return;
        const c = place.cam();
        try {
          const got = fitting.fit(s.pairs, { width: photo.width, height: photo.height, trust: solver.focalOf(photo.exif, photo.width, photo.height).trust }, { x: c.x, y: c.y, z: (Number(c.floor) || 0) + c.eye, heading: c.heading, tilt: c.tilt, roll: c.roll || 0, fov: photo.lens.fov });
          s.misses = got.misses; s.rms = got.rms; place.apply(got);
        } catch (err) { if (!err || !err.code) throw err; s.error = t('photo.fit.err.' + err.code); }
      }
      function changed() { solve(); draw(); drawMarks(); }
      function said() {
        if (s.error) return s.error;
        if (s.pairs.length < fitting.LEAST) return t('photo.fit.count', { n: s.pairs.length, least: fitting.LEAST });
        if (s.pairs.length === fitting.LEAST) return t('photo.fit.three');
        const worst = s.misses.indexOf(Math.max(...s.misses));
        return t(s.rms > LOOSE ? 'photo.fit.loose' : 'photo.fit.done', { n: s.pairs.length, share: percent(s.rms), worst: worst + 1, most: percent(s.misses[worst]) });
      }
      /** What to doubt although the points agree (K25): that they lie in one plane, and a camera under the floor. */
      const notes = h('div', { class: 'dm-stack-xs', role: 'status', 'data-photo-fit-notes': '' });
      function drawNotes() {
        const solved = s.on && !s.error && s.pairs.length >= fitting.LEAST; const under = -(Number(place.cam().eye) || 0);
        const flat = solved && fitting.inPlane(s.pairs.map((p) => p.at));
        replace(notes, flat ? h('p', { class: 'dm-warn dm-small', 'data-photo-fit-flat': '', text: t('photo.fit.flat') }) : null,
          solved && under > 0.005 ? h('p', { class: 'dm-error dm-small', 'data-photo-fit-under': '', text: t(place.floorName && place.floorName() ? 'photo.fit.under' : 'photo.fit.under.plain', { gap: i18n.formatNumber(under, { maximumFractionDigits: 2 }), storey: place.floorName ? place.floorName() : '' }) }) : null);
        notes.hidden = !notes.children.length;
      }
      function draw() {
        drawNotes();
        const go = basic.button({ label: t('photo.fit'), icon: 'map-pin', size: 'sm', pressed: String(s.on), title: t('photo.fit.tip'), 'data-photo-fit-on': '', onClick: () => { s.on = !s.on; s.next = null; if (s.on) place.begin(); draw(); drawMarks(); } });
        replace(panel, h('div', { class: 'dm-row-wrap' }, go,
          s.on ? basic.button({ title: t('tip.photo.fit.undo'), label: t('photo.fit.undo'), icon: 'undo-2', size: 'sm', variant: 'ghost', disabled: !s.pairs.length && !s.next, 'data-photo-fit-undo': '', onClick: () => { if (s.next) s.next = null; else s.pairs.pop(); changed(); } }) : null),
        s.on ? h('p', { class: 'dm-small', role: 'status', 'data-photo-fit-step': s.next ? 'model' : 'photo', text: t(s.next ? 'photo.fit.model' : 'photo.fit.photo', { n: s.pairs.length + 1 }) }) : null,
        s.on ? h('p', { class: s.error || s.rms > LOOSE ? 'dm-error dm-small' : 'dm-help dm-small', 'data-photo-fit-said': String(s.pairs.length), text: said() }) : null, notes);
      }
      onPhoto.addEventListener('pointerdown', (ev) => {
        const at = shareOf(ev, onPhoto, place.cam().roll); if (at.some((v) => v < 0 || v > 1)) return;
        s.next = at; s.error = ''; draw(); drawMarks();
      });
      onModel.addEventListener('pointerdown', (ev) => {
        const hd = place.view(); if (!hd) return;
        if (!s.next) { s.error = t('photo.fit.first'); draw(); return; }
        const b = onModel.getBoundingClientRect(); const hit = hd.snapIn3d(ev.clientX - b.left, ev.clientY - b.top);
        if (!hit) { s.error = t('photo.fit.nothing'); draw(); return; }
        s.pairs.push({ uv: s.next, at: hit.at }); s.next = null; changed();
      });
      draw(); drawMarks();
      return { panel, onPhoto, onModel, state: s, moved: () => { drawMarks(); drawNotes(); } };
    }
    return { create };
  });
})();
