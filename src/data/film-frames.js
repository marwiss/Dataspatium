// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Pictures out of a film (P-153): the sharpest frame of each interval, read by the browser's own player on this computer and drawn on
 * a canvas. Nothing is sent anywhere, and a film the browser cannot play is refused in words.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/film-frames', [], () => {
    /** Frames looked at per interval, the width they are judged at, the most pictures and the greatest side of one. */
    const TRIES = 5; const JUDGED = 320; const MOST = 40; const SIDE = 4096;
    const WAIT = 15000;
    class FilmError extends Error { constructor(code) { super(code); this.code = code; } }

    /** How sharp a picture is: the variance of its Laplacian over its grey values. @param {{data: Uint8ClampedArray|number[]}} image @param {number} w @param {number} h */
    function sharpness(image, w, h) {
      const d = image.data; const g = new Float32Array(w * h); for (let i = 0; i < g.length; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
      let n = 0; let s = 0; let q = 0; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; const v = g[i - 1] + g[i + 1] + g[i - w] + g[i + w] - 4 * g[i]; n++; s += v; q += v * v; }
      return n ? q / n - (s / n) ** 2 : 0;
    }
    /** The times looked at, by interval: `every` seconds, or longer when the film would give more than `most`. @returns {number[][]} */
    function timesOf(duration, every, most = MOST) {
      const n = Math.max(1, Math.min(most, Math.round(duration / Math.max(0.2, every)))); const step = duration / n;
      return Array.from({ length: n }, (_, i) => Array.from({ length: TRIES }, (__, k) => (i + (k + 0.5) / TRIES) * step));
    }
    /** The browser's player on a file. @param {Blob} file @returns {Promise<{duration: number, width: number, height: number, seek: (t: number) => Promise<void>, picture: any, close: () => void}>} */
    async function player(file) {
      const video = document.createElement('video'); video.muted = true; video.playsInline = true; video.preload = 'auto'; const url = URL.createObjectURL(file); const close = () => { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); };
      const next = (name, start) => new Promise((resolve, reject) => { const end = (fn, v) => { clearTimeout(timer); video.removeEventListener(name, ok); video.removeEventListener('error', no); fn(v); }; const ok = () => end(resolve, undefined); const no = () => end(reject, new FilmError('play')); const timer = setTimeout(no, WAIT); video.addEventListener(name, ok); video.addEventListener('error', no); start(); });
      try {
        await next('loadeddata', () => { video.src = url; });
        // A film recorded in a browser may not say how long it is until its end has been asked for.
        if (!Number.isFinite(video.duration)) await next('seeked', () => { video.currentTime = 1e7; });
        if (!Number.isFinite(video.duration) || !video.videoWidth) throw new FilmError('play');
      } catch (err) { close(); throw err; }
      return { duration: video.duration, width: video.videoWidth, height: video.videoHeight, picture: video, close, seek: (t) => (Math.abs(video.currentTime - t) < 0.001 ? Promise.resolve() : next('seeked', () => { video.currentTime = Math.min(t, video.duration - 0.01); })) };
    }
    /**
     * The sharpest frame of each interval as JPEG files named by the film and the time.
     * @param {File} file @param {{every?: number, most?: number, signal?: AbortSignal, progress?: (done: number, of: number) => void, open?: (file: Blob) => Promise<any>}} [o]
     * @returns {Promise<File[]>}
     */
    async function frames(file, o = {}) {
      const film = await (o.open || player)(file); const out = [];
      try {
        const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }; const small = canvas(JUDGED, Math.max(3, Math.round(JUDGED * film.height / film.width))); const sc = /** @type {CanvasRenderingContext2D} */ (small.getContext('2d', { willReadFrequently: true }));
        const k = Math.min(1, SIDE / Math.max(film.width, film.height)); const full = canvas(Math.round(film.width * k), Math.round(film.height * k)); const fc = /** @type {CanvasRenderingContext2D} */ (full.getContext('2d')); const base = String(file.name || 'film').replace(/\.[^.]*$/, ''); const rows = timesOf(film.duration, o.every || 2, o.most);
        for (const [i, times] of rows.entries()) {
          let best = -1;
          for (const t of times) {
            if (o.signal && o.signal.aborted) throw new DOMException('stopped', 'AbortError');
            await film.seek(t); sc.drawImage(film.picture, 0, 0, small.width, small.height); const v = sharpness(sc.getImageData(0, 0, small.width, small.height), small.width, small.height);
            if (v > best) { best = v; fc.drawImage(film.picture, 0, 0, full.width, full.height); full.dataset.at = String(t); }
          }
          const at = Number(full.dataset.at); const blob = /** @type {Blob|null} */ (await new Promise((resolve) => full.toBlob(resolve, 'image/jpeg', 0.92)));
          // Out of memory the browser gives no picture, and a file made of that would hold the word null.
          if (!blob) throw new Error(D.t('photo.err.frame'));
          const time = `${String(Math.floor(at / 60)).padStart(2, '0')}-${(at % 60).toFixed(1).padStart(4, '0')}`;
          out.push(new File([blob], `${base} ${time}.jpg`, { type: 'image/jpeg' })); if (o.progress) o.progress(i + 1, rows.length);
        }
      } finally { film.close(); }
      return out;
    }
    return { sharpness, timesOf, frames, player, MOST };
  });
})();
