// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A film of a view that changes step by step (P-693): each picture is drawn on a canvas of the film's own with its text below, and
 * recorded with MediaRecorder (WebM, an open format, before MP4, which Safari alone needs), or kept as a series of PNG pictures in a
 * ZIP where the browser cannot record or the person rather has pictures. The recording runs in real time, since MediaRecorder
 * stamps what it is shown when it is shown, and rests while a picture takes longer to draw than it is shown. Nothing is saved here: the caller gets the file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/film', ['viz/theme', 'platform/storage/zip'], (theme, zip) => {
    /** The most pictures in a film, and its widest picture. */
    const LIMITS = { frames: 600, width: 1280 };
    const TYPES = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
    /** The kind of film the browser can record, '' when it cannot. */
    function typeOf() {
      const R = globalThis.MediaRecorder;
      if (typeof R !== 'function' || typeof HTMLCanvasElement !== 'function' || !HTMLCanvasElement.prototype.captureStream) return '';
      return TYPES.find((x) => R.isTypeSupported(x)) || '';
    }
    /** The steps from the first to the last, `by` apart, the last always with. @param {number} first @param {number} last @param {number} by @returns {number[]} */
    function stepsOf(first, last, by) {
      const out = []; const each = Math.max(1, Math.round(by) || 1, Math.ceil((last - first + 1) / (LIMITS.frames - 1)));
      for (let x = first; x < last; x += each) out.push(x);
      return out.concat(last >= first ? [last] : []);
    }
    /** The size of the film from its first picture: whole, even pixels, at most `LIMITS.width` wide, with room for the text. */
    function sizeOf(width, height) {
      const k = Math.min(1, LIMITS.width / Math.max(1, width)); const even = (v) => Math.max(2, Math.round(v / 2) * 2);
      const w = even(width * k); const h = even(height * k); const band = even(Math.max(28, w * 0.04));
      return { width: w, height: h + band, picture: h, band };
    }
    /** @param {HTMLCanvasElement} canvas @param {{image: CanvasImageSource, text: string}} frame @param {ReturnType<typeof sizeOf>} size */
    function compose(canvas, frame, size) {
      const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); const tk = theme.tokens();
      g.fillStyle = tk.background; g.fillRect(0, 0, size.width, size.height);
      g.drawImage(frame.image, 0, 0, size.width, size.picture);
      g.fillStyle = tk.text; g.font = `600 ${Math.round(size.band * 0.5)}px ${tk.font}`; g.textBaseline = 'middle';
      g.fillText(frame.text, size.band * 0.4, size.picture + size.band / 2, size.width - size.band * 0.8);
    }
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    /**
     * @param {number[]} steps @param {(step: number) => {image: any, text: string, name?: string}|Promise<{image: any, text: string, name?: string}>} frameOf draws a step and gives its picture
     * @param {{as: 'film'|'pictures', ms: number, signal?: {cancelled: boolean}, onStep?: (n: number, of: number) => void}} options ms: how long a picture is shown
     * @returns {Promise<{blob: Blob, ext: string, frames: number, seconds: number, width: number, height: number}|null>} null when cancelled
     */
    async function make(steps, frameOf, options) {
      if (!steps.length) throw new Error(D.t('film.err.none'));
      const list = steps.slice(0, LIMITS.frames); const gone = () => !!(options.signal && options.signal.cancelled);
      let next = await frameOf(list[0]); const size = sizeOf(next.image.width, next.image.height);
      const canvas = document.createElement('canvas'); canvas.width = size.width; canvas.height = size.height;
      compose(canvas, next, size);
      const film = options.as === 'film' ? typeOf() : '';
      const done = (blob, ext, seconds) => ({ blob, ext, frames: list.length, seconds, width: size.width, height: size.height });
      if (!film) {
        const files = /** @type {Record<string, Uint8Array>} */ ({}); const digits = String(list.length).length;
        for (let i = 0; i < list.length; i++) {
          if (i) { next = await frameOf(list[i]); compose(canvas, next, size); }
          const png = /** @type {Blob|null} */ (await new Promise((r) => canvas.toBlob(r, 'image/png')));
          if (gone()) return null;
          if (!png) throw new Error(D.t('viz.err.png'));
          files[`${String(i + 1).padStart(digits, '0')}${next.name ? '-' + next.name : ''}.png`] = new Uint8Array(await png.arrayBuffer());
          if (options.onStep) options.onStep(i + 1, list.length);
        }
        return done(await zip.createZip(files, { level: 0 }), 'zip', 0);
      }
      const stream = canvas.captureStream(30); const recorder = new MediaRecorder(stream, { mimeType: film, videoBitsPerSecond: 5e6 }); const parts = /** @type {Blob[]} */ ([]);
      const ended = new Promise((resolve, reject) => { recorder.onstop = resolve; recorder.onerror = (ev) => reject(/** @type {any} */ (ev).error || new Error(D.t('film.err.record'))); });
      ended.catch(() => {});
      recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size) parts.push(ev.data); };
      let seconds = 0;
      try {
        recorder.start(1000);
        // A picture that takes longer to draw than it is shown would make the film slower than its own times: the recorder rests meanwhile (P-2481).
        let slow = false; let shown = 0;
        for (let i = 0; i < list.length && !gone(); i++) {
          let from = performance.now();
          if (i) {
            const rests = slow && recorder.state === 'recording'; if (rests) recorder.pause();
            next = await frameOf(list[i]); const now = performance.now(); slow = now - from > options.ms * 0.8;
            if (rests && recorder.state === 'paused') { recorder.resume(); from = now; }
          }
          // Drawn also when it is the same as before: a stream only has the pictures drawn while it runs.
          compose(canvas, next, size);
          if (options.onStep) options.onStep(i + 1, list.length);
          await wait(Math.max(0, options.ms - (performance.now() - from))); shown += performance.now() - from;
          if (recorder.state === 'inactive') break;
        }
        compose(canvas, next, size); await wait(100); seconds = (shown + 100) / 1000;
      } finally {
        if (recorder.state !== 'inactive') recorder.stop();
        else if (!parts.length) for (const x of stream.getTracks()) x.stop();
      }
      await ended;
      for (const x of stream.getTracks()) x.stop();
      if (gone()) return null;
      if (!parts.length) throw new Error(D.t('film.err.record'));
      return done(new Blob(parts, { type: film.split(';')[0] }), film.includes('mp4') ? 'mp4' : 'webm', seconds);
    }
    return { LIMITS, typeOf, stepsOf, sizeOf, make };
  });
})();
