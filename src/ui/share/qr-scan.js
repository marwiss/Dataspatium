// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Reading a QR code with the computer's camera (Dela's Enheter: another device's offer or a phone's answer): a dialog with the
 * camera's picture, read a few times a second with the browser's BarcodeDetector where it has one, else with jsQR (vendor/jsqr,
 * Apache-2.0, loaded on first use). Nothing leaves the computer; the browser asks for the camera itself, and the camera is turned
 * off when the dialog closes. `decode` reads one picture (ImageData), for tests and for a file of a code. Dataspatium Mobil shows the
 * camera in its own page and reads it with `reader` (P-580: Safari and Firefox have no BarcodeDetector).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/qr-scan', ['ui/base', 'ui/overlays'], (base, overlays) => {
    const { h, t } = base;
    /** How often the picture is read, in ms. */
    const EVERY = 250;

    /** True when the browser can show a camera at all. */
    const available = () => !!(globalThis.navigator && navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');
    /** jsQR, loaded once. @returns {Promise<any>} */
    let loading = null;
    function jsqr() {
      if (typeof globalThis.jsQR === 'function') return Promise.resolve(globalThis.jsQR);
      if (!loading) loading = D.assets.loadVendorScript('vendor/jsqr/jsQR.js').then(() => { if (typeof globalThis.jsQR !== 'function') throw new Error(t('devices.scan.err')); return globalThis.jsQR; }).catch((err) => { loading = null; throw err; });
      return loading;
    }
    /**
     * The text of a QR code in a picture, or null. @param {ImageData} image
     * @param {{detector?: any}} [options] a BarcodeDetector when the browser has one @returns {Promise<string|null>}
     */
    async function decode(image, options = {}) {
      if (options.detector) {
        try { const found = await options.detector.detect(image); if (found && found[0] && found[0].rawValue) return String(found[0].rawValue); } catch (_e) { /* fall back to jsQR */ }
      }
      const read = await jsqr();
      const code = read(image.data, image.width, image.height, { inversionAttempts: 'attemptBoth' });
      return code && code.data ? String(code.data) : null;
    }
    /** The browser's own reader of QR codes, or null. */
    function ownDetector() {
      const Detector = /** @type {any} */ (globalThis).BarcodeDetector;
      try { return Detector ? new Detector({ formats: ['qr_code'] }) : null; } catch (_e) { return null; }
    }
    /** What the camera shows now, at most 960 pixels wide. @param {HTMLVideoElement} video @param {HTMLCanvasElement} canvas @returns {ImageData} */
    function picture(video, canvas) {
      const w = Math.min(960, video.videoWidth); const hgt = Math.round(video.videoHeight * (w / video.videoWidth));
      canvas.width = w; canvas.height = hgt;
      const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true }));
      g.drawImage(video, 0, 0, w, hgt);
      return g.getImageData(0, 0, w, hgt);
    }
    /**
     * A reader of the codes a playing video shows: the browser's own where it has one, else jsQR, loaded here so that a failure is
     * told before the camera opens. @returns {Promise<(video: HTMLVideoElement) => Promise<string[]>>}
     */
    async function reader() {
      const detector = ownDetector();
      if (!detector) await jsqr();
      const canvas = document.createElement('canvas');
      return async (video) => {
        if (!video.videoWidth) return [];
        if (detector) {
          try { return (await detector.detect(video)).map((c) => String(c.rawValue || '')).filter(Boolean); } catch (_e) { /* no service behind it: jsQR */ }
        }
        const text = await decode(picture(video, canvas));
        return text ? [text] : [];
      };
    }
    /** Loads jsQR where the scan will need it, so that it is at hand without a network. @returns {Promise<void>} */
    async function prepare() { if (available() && !ownDetector()) await jsqr(); }
    /**
     * Show the camera and resolve with the first code read (one that `accept` takes, when given), or null when closed.
     * @param {{accept?: (text: string) => boolean, title?: string, hint?: string}} [options] @returns {Promise<string|null>}
     */
    async function scan(options = {}) {
      if (!available()) throw new Error(t('devices.scan.none'));
      const video = /** @type {HTMLVideoElement} */ (h('video', { class: 'dm-qr-video', playsinline: '', muted: '', 'data-qr-video': '' }));
      video.muted = true; // the attribute set by script does not mute, and a browser may refuse to play what is not muted
      const note = h('p', { class: 'dm-help dm-small', 'aria-live': 'polite', text: options.hint || t('devices.scan.hint') });
      let stream = null; let timer = null; let done = null; let found = null;
      const detector = ownDetector();
      const canvas = document.createElement('canvas');
      const stop = () => { if (timer) clearTimeout(timer); timer = null; if (stream) for (const track of stream.getTracks()) track.stop(); stream = null; };
      const tick = async () => {
        timer = null;
        if (!stream || !video.videoWidth) { timer = setTimeout(tick, EVERY); return; }
        try {
          const text = await decode(picture(video, canvas), { detector });
          if (text && (!options.accept || options.accept(text))) { found = text; stop(); if (done) done(true); return; }
          if (text) note.textContent = options.hint ? t('qrscan.other') : t('devices.scan.other');
        } catch (err) { note.textContent = String((err && err.message) || err); }
        if (stream) timer = setTimeout(tick, EVERY);
      };
      const body = (finish) => {
        done = finish;
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then((s) => {
          stream = s; video.srcObject = s; video.play().catch(() => {}); tick();
        }).catch((err) => { note.textContent = t('devices.scan.denied', { error: String((err && err.name) || err) }); note.className = 'dm-error dm-small'; });
        return h('div', { class: 'dm-stack-sm', 'data-qr-scan': '' }, video, note);
      };
      try {
        await overlays.dialog.open({ title: options.title || t('devices.scan.title'), help: 'dela#enheter', body, actions: [{ label: t('common.cancel'), value: false }] });
      } finally { stop(); }
      return found;
    }
    return { available, decode, scan, jsqr, reader, prepare };
  });
})();
