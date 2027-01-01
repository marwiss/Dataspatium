// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Before the boot loader: the tests assert Swedish messages and drive the shell themselves (language, course, consent). */
try { localStorage.setItem('dataspatium.lang', 'sv'); localStorage.setItem('dataspatium.course', '{"status":"closed","step":0}'); localStorage.setItem('dataspatium.consent', 'granted'); } catch (e) { /* storage may be unavailable */ }
// The tests reach every module directly, so the boot loader loads every group of scripts at start (src/boot.js GROUPS); the page
// tests/lazy.html (data-groups="start" on this script) loads only the start list, as the app does, and tries what waits for a group.
if (/[?&]first=mobile/.test(location.search)) /** @type {any} */ (globalThis).DATASPATIUM_PROFILE = 'mobile'; // a step of tests/first.js
// ?datum=2027-03-01: the page's clock says that day, for the tests that a rule's change of date would break (LD-344). Only now and new Date()
// are moved, a whole number of days that stays the same while the page lives, here, in the page's frames and in its workers. The app is as it is.
/** @param {any} root a window or a worker's scope @param {number} days how many days its clock is ahead */
function moveClock(root, days) {
  const Own = root.Date; if (!days || Own.movedDays) return; const real = Own.now; const now = function () { return real.call(Own) + days * 86400000; };
  const Moved = new Proxy(Own, {
    construct: function (target, args, made) { return Reflect.construct(target, args.length ? args : [now()], made === Moved ? target : made); },
    apply: function (target) { return new target(now()).toString(); },
  });
  Own.now = now; Own.movedDays = days; Own.prototype.constructor = Moved; root.Date = Moved;
}
const clockDays = (function () {
  const asked = /[?&]datum=(\d{4})-(\d\d)-(\d\d)/.exec(location.search); if (!asked) return 0;
  const today = new Date(); return Math.round((Date.UTC(+asked[1], +asked[2] - 1, +asked[3]) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000);
})();
if (clockDays) {
  moveClock(globalThis, clockDays);
  const first = '(' + moveClock.toString() + ')(globalThis, ' + clockDays + ');\n';
  globalThis.Blob = new Proxy(Blob, { construct(target, args, made) {
    const script = args[1] && args[1].type === 'text/javascript' && Array.isArray(args[0]);
    return Reflect.construct(target, script ? [[first, ...args[0]], args[1]] : args, made);
  } });
}
const forFrame = !!(document.currentScript && document.currentScript.getAttribute('data-canvas'));
if (!forFrame && !(document.currentScript && document.currentScript.getAttribute('data-groups') === 'start')) /** @type {any} */ (globalThis).DATASPATIUM_PROFILE = 'all';
// Nobody is there to answer when the browser asks for the position. Safari lays that question over the page and leaves it there, and no focus is
// shown in any test after it (P-2968). So the answer is no at once, here and in the frames of the page; a test that needs a position gives its own.
{
  const refuse = (/** @type {any} */ root) => {
    const own = root && root.Geolocation && root.Geolocation.prototype; if (!own) return;
    const no = function (/** @type {any} */ _ok, /** @type {any} */ bad) { if (bad) setTimeout(() => bad({ code: 1, message: 'The tests give no position', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }), 0); return 0; };
    own.getCurrentPosition = no; own.watchPosition = no;
  };
  const script = document.currentScript && /** @type {any} */ (document.currentScript).src;
  const lend = (/** @type {any} */ frame) => { if (!/[?&]canvas=software/.test(location.search) || !/[/]m[/]index[.]html$/.test(frame.contentWindow.location.pathname)) return; const s = frame.contentDocument.createElement('script'); s.src = script; s.setAttribute('data-canvas', 'software'); frame.contentDocument.head.appendChild(s); };
  refuse(globalThis);
  document.addEventListener('load', (ev) => { const frame = /** @type {any} */ (ev.target); if (frame && frame.localName === 'iframe') { try { refuse(frame.contentWindow); moveClock(frame.contentWindow, clockDays); lend(frame); } catch (_e) { /* a page of another origin */ } } }, true);
}
// ?canvas=software: this machine's browser gives no canvas on the graphics card, also to a page without the app (P-1673), so every canvas
// of the tests is asked for in memory: here, in the workers and in the pages whose scripts are made from text. The app never does this.
// A page in a frame, such as the phone's, is no page made from text: it gets this script too, for the canvases alone.
if (forFrame || /[?&]canvas=software/.test(location.search)) {
  const inMemory = function () {
    const root = /** @type {any} */ (globalThis); if (root.DATASPATIUM_CANVAS_IN_MEMORY) return; root.DATASPATIUM_CANVAS_IN_MEMORY = true;
    [root.HTMLCanvasElement, root.OffscreenCanvas].forEach(function (Canvas) {
      if (!Canvas) return; const own = Canvas.prototype.getContext;
      Canvas.prototype.getContext = function (/** @type {string} */ kind, /** @type {any} */ options) { return kind === '2d' ? own.call(this, kind, Object.assign({}, options, { willReadFrequently: true })) : own.apply(this, arguments); };
    });
    // A picture made from bare pixels, from a file or from an OffscreenCanvas comes out empty there as well, without an error. It is made from a
    // canvas in memory instead, and a page gets that canvas itself, drawn as a picture is: a bitmap that came out right has lost its pixels 0.3 s later there (P-793).
    const bitmap = root.createImageBitmap;
    if (bitmap && root.OffscreenCanvas) root.createImageBitmap = function (/** @type {any} */ from) {
      const given = arguments; const rest = Array.prototype.slice.call(given, 1); const page = typeof document !== 'undefined'; const plain = function () { return bitmap.apply(root, given); };
      const canvas = function (/** @type {number} */ w, /** @type {number} */ h) { if (!page) return new OffscreenCanvas(w, h); const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
      const drawn = function (/** @type {any} */ x, /** @type {number} */ w, /** @type {number} */ h) { const c = canvas(w, h); /** @type {any} */ (c.getContext('2d')).drawImage(x, 0, 0); return c; };
      const empty = function (/** @type {any} */ x) { const g = /** @type {any} */ (canvas(24, 24).getContext('2d')); g.drawImage(x, 0, 0, 24, 24); const d = g.getImageData(0, 0, 24, 24).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return false; return true; };
      /** The part asked for, in the size asked for, as a canvas with a picture's close(). */
      const stand = function (/** @type {any} */ c) {
        const o = rest.find(function (x) { return x && typeof x === 'object'; }) || {}; const cut = typeof rest[0] === 'number' ? rest.slice(0, 4) : [0, 0, c.width, c.height];
        const w = o.resizeWidth || (o.resizeHeight ? Math.round((cut[2] * o.resizeHeight) / cut[3]) : cut[2]); const h = o.resizeHeight || Math.round((cut[3] * w) / cut[2]); const out = /** @type {any} */ (canvas(w, h)); const g = out.getContext('2d');
        if (o.imageOrientation === 'flipY') { g.translate(0, h); g.scale(1, -1); } g.drawImage(c, cut[0], cut[1], cut[2], cut[3], 0, 0, w, h); out.close = function () { out.width = 0; }; return out;
      };
      const make = function (/** @type {any} */ c) { const own = page ? stand(c) : null; return own && !empty(own) ? Promise.resolve(own) : bitmap.apply(root, [c].concat(rest)); };
      if (from instanceof ImageData) { const c = canvas(from.width, from.height); /** @type {any} */ (c.getContext('2d')).putImageData(from, 0, 0); return make(c); }
      if (!page) return plain();
      if (from instanceof OffscreenCanvas || from instanceof HTMLCanvasElement) {
        const g = /** @type {any} */ (from.width && from.height ? from.getContext('2d') : null); if (!g) return plain();
        const c = canvas(from.width, from.height); /** @type {any} */ (c.getContext('2d')).putImageData(g.getImageData(0, 0, from.width, from.height), 0, 0); return make(c);
      }
      if (!(from instanceof root.Blob)) return plain();
      const url = URL.createObjectURL(from); const img = new Image();
      return new Promise(function (resolve, reject) { img.onload = resolve; img.onerror = reject; img.src = url; }).then(function () { return make(drawn(img, img.naturalWidth, img.naturalHeight)); }, plain).finally(function () { URL.revokeObjectURL(url); });
    };
  };
  inMemory();
  const first = '(' + inMemory.toString() + ')();\n';
  globalThis.Blob = new Proxy(Blob, { construct(target, args, made) {
    const script = args[1] && args[1].type === 'text/javascript' && Array.isArray(args[0]);
    return Reflect.construct(target, script ? [[first, ...args[0]], args[1]] : args, made);
  } });
}
// ?lines=1 keeps the lines of the run where a driver can read them: Safari shows its console to nobody (tools/safari_tests.py).
if (/[?&]lines=1/.test(location.search)) {
  const lines = /** @type {any} */ (globalThis).DATASPATIUM_LINES = [];
  // A spot of two pixels that is painted anew all the time: a window where nothing is painted has its timers held back to whole seconds (P-3318).
  // It stands outside the body, and nothing can be pressed on it.
  const spot = document.createElement('div'); spot.setAttribute('aria-hidden', 'true'); let odd = false;
  spot.style.cssText = 'position:fixed; right:0; bottom:0; width:2px; height:2px; z-index:2147483647; pointer-events:none;';
  document.documentElement.append(spot);
  const paint = () => { odd = !odd; spot.style.background = odd ? '#777777' : '#888888'; requestAnimationFrame(paint); }; paint();
  const log = console.log;
  // Whether a canvas can be read before anything of the app has run (P-1673): the harness looks again before the first test.
  let works = 'yes';
  try { const c = document.createElement('canvas'); c.width = 10; c.height = 10; const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 10, 10); if (g.getImageData(5, 5, 1, 1).data[0] !== 255) works = 'blank'; } catch (e) { works = String(e && e.name); }
  lines.push('DATASPATIUM-LOG: canvas | works: ' + works + ' before the first script of the page');
  // Why the page came anew: a page that was left says so itself, one whose process ended does not, and a loader that lost its mark in
  // the session's storage would load the page again and again.
  let left = 'the first'; let mark = 'none';
  try { left = localStorage.getItem('dataspatium.tests.left') || left; mark = String(sessionStorage.getItem('dataspatium.isolation.reload')); localStorage.setItem('dataspatium.tests.left', 'the page before ended without a word'); } catch (_e) { /* no storage */ }
  addEventListener('pagehide', () => { try { localStorage.setItem('dataspatium.tests.left', 'the page before was left after ' + Math.round(performance.now()) + ' ms'); } catch (_e) { /* no storage */ } });
  const entry = /** @type {any} */ (performance.getEntriesByType('navigation')[0]);
  lines.push('DATASPATIUM-LOG: load | ' + (entry ? entry.type : '?') + ', ' + left + ', isolation mark ' + mark + ', worker ' + !!(navigator.serviceWorker && navigator.serviceWorker.controller));
  console.log = function (...args) { if (/^DATASPATIUM-/.test(String(args[0]))) lines.push(String(args[0])); log.apply(console, args); };
}
// Every breach of the content policy is written to the log, so that the whole suite shows what the policy stops.
document.addEventListener('securitypolicyviolation', function (e) { console.log('DATASPATIUM-LOG: CSP | ' + e.violatedDirective + ' ' + (e.blockedURI || '') + ' ' + (e.sourceFile || '') + ':' + (e.lineNumber || 0)); });
