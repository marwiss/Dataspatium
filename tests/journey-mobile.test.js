// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dataspatium Mobil from beginning to end with a finger, at the sizes of two phones (360 × 740 and 412 × 915): the page itself in a
 * frame of that size, paired with this page as its computer. Every view is walked and looked at: nothing sideways, every control at
 * least 44 px, named, whole and possible to reach, every field in sight when the keyboard takes its part of the screen; and the page is
 * closed and opened again where a phone may drop it. The computer's side is only called to send and to read what came.
 * A remark on a plan goes the whole way on the page m/index.html itself where it is served, else on the page as it is written there: only
 * the phone's own list of files is loaded, so a module that is missing in it stops the journey (P-2548).
 * What a person would stumble on is written to the run's log as `RESA | <part> | …`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (key, more) => D.require('ui/i18n').t(key, more);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  /** The least a finger hits, and what a phone's keyboard takes of the height. */
  const FINGER = 43.5; const KEYBOARD = 320;
  const CONTROLS = 'button, select, textarea, summary, a[href], input:not([type="hidden"]):not([type="file"]):not([hidden])';
  async function until(fn, ms, what) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > Math.max(ms, 10000)) throw new Error(`waited ${Math.round(Math.max(ms, 10000) / 1000)} s for ${typeof what === 'function' ? what() : what}`); await wait(30); }
  }

  /** A phone: the page m/index.html in a frame, and the finger on it. @param {number} width @param {number} height @param {boolean} [served] the page itself, where this one is served too */
  function phoneOf(width, height, served) {
    const at = (path) => new URL(path, location.href).href;
    let frame = /** @type {any} */ (null); let app = /** @type {any} */ (null); let a11y = /** @type {any} */ (null); let certificate = /** @type {any} */ (null); let next = 60;
    const camera = { code: '', refuse: false };
    const part = { name: '', failed: /** @type {string[]} */ ([]) };
    const log = (text) => console.log(`DATASPATIUM-LOG: RESA | mobil ${width} | ${part.name} | ${text}`.replace(/\s*\n\s*/g, ' ').slice(0, 900));
    const win = () => frame.contentWindow; const doc = () => frame.contentDocument; const root = () => doc().getElementById('app');
    const all = (sel, from) => /** @type {any[]} */ (Array.from((from || root()).querySelectorAll(sel)));
    const dialogEl = () => all('dialog[open]', doc()).pop() || null; const menuEl = () => all('.dm-menu', doc()).pop() || null;
    const nameOf = (el) => squash(a11y.nameOf(el));
    const seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && a11y.exposed(el); };
    /** What is in front: a menu, a dialog or the page. */
    const front = () => menuEl() || dialogEl() || root();
    /** What a finger may press of a control: a switch or a box is pressed on its label. */
    const target = (el) => (el.matches('[type="checkbox"], [type="radio"]') && el.closest('label')) || el;
    const middle = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    const hits = (el) => { const m = middle(el); const top = doc().elementFromPoint(m.x, m.y); return !!top && (el.contains(top) || !!(top.closest('label') && top.closest('label').contains(el))); };
    const coverOf = (el) => { const m = middle(el); const top = doc().elementFromPoint(m.x, m.y); return top ? 'under ' + (top.getAttribute('class') || top.tagName) : 'outside the screen'; };

    /** The page as it is written in m/index.html, which a page opened from the disk cannot read or reach into. */
    async function open() {
      await close();
      frame = document.createElement('iframe'); frame.title = 'Mobil'; frame.style.cssText = `position:fixed; left:0; top:0; width:${width}px; height:${height}px; border:0; z-index:9999; background:white;`;
      // A page of its own first: the empty one a frame starts with has no history for the phone's Back.
      const itself = !!served && location.protocol !== 'file:';
      if (itself) frame.src = at('../m/index.html'); else frame.srcdoc = '<!doctype html><title>Mobil</title>';
      await new Promise((resolve) => { frame.onload = resolve; document.body.appendChild(frame); }); frame.onload = null;
      const w = win();
      const media = w.navigator.mediaDevices;
      // On the prototype: Safari lets go of `mediaDevices` when nobody holds it, and what stood on it is then gone (P-2332).
      if (media) Object.defineProperty(Object.getPrototypeOf(media), 'getUserMedia', { configurable: true, value: async () => { if (camera.refuse) throw new w.DOMException('Permission denied', 'NotAllowedError'); return picture(); } });
      const css = ['src/ui/design/tokens.css', 'src/ui/design/base.css', 'src/ui/design/components.css', 'src/mobile/mobile.css'];
      const js = (path) => `<script src="${at('../' + path)}"><\/script>`;
      if (!itself) {
      w.document.open();
      // The entry Back comes home to has the written page's address, not the empty one's.
      w.history.replaceState(null, '', location.href.split('#')[0]);
      w.document.write(`<!doctype html><html lang="sv"><head><meta charset="utf-8"><title>Dataspatium Mobil</title>${css.map((x) => `<link rel="stylesheet" href="${at('../' + x)}">`).join('')}${js('src/mobile/profile.js')}${js('src/boot.js')}</head><body><div id="app"></div>${js('src/mobile/start.js')}</body></html>`);
      w.document.close();
      }
      await until(() => w.Dataspatium && w.Dataspatium.mobile && root() && root().querySelector('.dm-m'), 40000, 'the phone\'s page');
      app = w.Dataspatium.mobile;
      if (!a11y || a11y.of !== w) await new Promise((resolve, reject) => { const s = w.document.createElement('script'); s.src = at('a11y.js'); s.onload = resolve; s.onerror = () => reject(new Error('a11y.js')); w.document.head.appendChild(s); });
      a11y = Object.assign({ of: w }, w.Dataspatium.require('tests/a11y'));
      certificate = certificate || await RTCPeerConnection.generateCertificate(/** @type {any} */ ({ name: 'ECDSA', namedCurve: 'P-256' }));
      Object.assign(app.options, { certificate, geolocation: { getCurrentPosition: (ok) => { setTimeout(() => ok({ coords: { latitude: 63.8258, longitude: 20.263, accuracy: 7 }, timestamp: Date.now() }), 0); } } });
      // A made pointer cannot be captured; the browser captures a finger by itself.
      for (const name of ['setPointerCapture', 'releasePointerCapture']) { const own = w.Element.prototype[name]; w.Element.prototype[name] = function (id) { try { own.call(this, id); } catch (_e) { /* a made pointer */ } }; }
    }
    /**
     * The page is dropped where it stands: the app is gone before anything else happens. Its entry in the history goes with it, since
     * Safari 27 itself ends when a written frame is taken away with an entry left and the next frame goes back (P-2332).
     */
    async function close() {
      if (app) { try { app.destroy(); } catch (_e) { /* closing */ } } app = null;
      const w = frame && win();
      if (w && w.history.state && w.history.state.dmMobile) { let gone = false; w.addEventListener('popstate', () => { gone = true; }); w.history.back(); await until(() => gone, 5000, 'the page\'s entry to leave the history'); }
      if (frame) frame.remove(); frame = null;
    }

    /** What the camera sees: the code held before it. */
    async function picture() {
      const rows = camera.code ? await D.require('ui/qr').matrix(camera.code) : []; const px = 6; const canvas = document.createElement('canvas'); canvas.width = canvas.height = ((rows.length || 25) + 8) * px;
      const g = /** @type {any} */ (canvas.getContext('2d')); const stream = /** @type {any} */ (canvas).captureStream(10);
      const timer = setInterval(() => {
        if (stream.getTracks().every((x) => x.readyState === 'ended')) { clearInterval(timer); return; }
        g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); g.fillStyle = '#000';
        rows.forEach((row, r) => row.forEach((dark, c) => { if (dark) g.fillRect((c + 4) * px, (r + 4) * px, px, px); }));
      }, 80);
      return stream;
    }

    // ---- the finger ----
    const send = (el, type, x, y, id) => el.dispatchEvent(new (win().PointerEvent)(type, { bubbles: true, cancelable: true, composed: true, view: win(), pointerId: id, pointerType: 'touch', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y }));
    /** @param {any} el @param {() => any} [again] finds it by its name: the page may be drawn anew before the finger is down, as when the phone is ready to work without a network, and a person presses what then stands there */
    async function reach(el, again) {
      if (!hits(el)) { el.scrollIntoView({ block: 'center', inline: 'nearest' }); await wait(30); }
      await until(() => { const now = !el.isConnected && again ? again() : null; if (now && !now.disabled) { el = now; if (!hits(el)) el.scrollIntoView({ block: 'center', inline: 'nearest' }); } return hits(el); }, 8000, () => `"${nameOf(el)}" to be reached by a finger (${el.isConnected ? coverOf(el) : 'drawn anew'}, at ${Math.round(middle(el).y)} of ${win().innerHeight}, the page at ${Math.round(win().scrollY)}; said: ${all('.dm-toast', doc()).map((x) => squash(x.textContent)).join(' | ')})`);
      return middle(el);
    }
    async function press(el) {
      if (el.disabled) throw new Error(`"${nameOf(el)}" is off: ${el.getAttribute('data-tip') || 'without a reason'}`);
      const name = nameOf(el); const m = await reach(target(el), () => find(name)); const under = doc().elementFromPoint(m.x, m.y); const id = next++;
      send(under, 'pointerdown', m.x, m.y, id); send(under, 'pointermove', m.x + 3, m.y + 2, id); send(under, 'pointerup', m.x + 3, m.y + 2, id);
      const focus = under.closest('button, a[href], input, select, textarea, [tabindex]'); if (focus) focus.focus({ preventScroll: true });
      under.dispatchEvent(new (win().MouseEvent)('click', { bubbles: true, cancelable: true, composed: true, view: win(), detail: 1, clientX: m.x, clientY: m.y }));
      await wait(60);
    }
    async function drag(el, dx) {
      await reach(el); const m = middle(el); const id = next++;
      send(el, 'pointerdown', m.x, m.y, id);
      for (let i = 1; i <= 6; i++) { await wait(16); send(el, 'pointermove', m.x + dx * i / 6, m.y, id); }
      send(el, 'pointerup', m.x + dx, m.y, id); await wait(80);
    }
    const find = (name, start) => { const list = all('button, summary, a[href], [role="menuitem"]', front()).filter(seen); return list.find((el) => nameOf(el) === squash(name)) || (start ? list.find((el) => nameOf(el).startsWith(squash(name))) : null) || null; };
    async function click(name, start = false) {
      const el = await until(() => { const x = find(name, start); return x && !x.disabled ? x : null; }, 12000, `"${name}"`).catch((err) => { throw new Error(`${err.message}; there is: ${all('button, summary', front()).filter(seen).map((x) => nameOf(x).slice(0, 40)).join(' | ')}`); });
      await press(el);
    }
    async function type(sel, value) {
      const el = await until(() => root().querySelector(sel + ' :is(input, textarea)') || (dialogEl() && dialogEl().querySelector(sel)), 5000, sel);
      await reach(el); el.focus({ preventScroll: true });
      const own = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value'); if (own && own.set) own.set.call(el, value); else el.value = value;
      el.dispatchEvent(new (win().Event)('input', { bubbles: true })); await wait(30);
    }
    const leave = async () => { const el = doc().activeElement; if (el && el.matches('input, textarea')) { el.dispatchEvent(new (win().Event)('change', { bubbles: true })); el.blur(); } await wait(30); };
    async function choose(sel, value) { const el = await until(() => root().querySelector(sel + ' select'), 5000, sel); await reach(el); el.value = value; if (el.value !== value) throw new Error(`${sel} does not offer ${value}`); el.dispatchEvent(new (win().Event)('change', { bubbles: true })); await wait(60); }

    // ---- what a person sees ----
    /** A view: nothing sideways, and every control large enough, named, whole and within reach. @param {string} where */
    async function look(where) {
      const wrong = /** @type {string[]} */ ([]); const box = front(); const w = win();
      const wide = Math.max(doc().documentElement.scrollWidth, doc().body.scrollWidth); if (wide > w.innerWidth + 1) wrong.push(`the page is ${wide} px wide`);
      const toasts = all('.dm-toasts', doc()); const head = root().querySelector('.dm-m-head').getBoundingClientRect();
      for (const x of all('.dm-toast', doc()).filter(seen)) if (x.getBoundingClientRect().top < head.bottom - 1) wrong.push('a message lies over the page\'s head');
      for (const x of toasts) x.style.visibility = 'hidden';
      const y = w.scrollY;
      const list = all(CONTROLS, box).filter((el) => (seen(el) || (el.matches('[type="checkbox"], [type="radio"]') && seen(target(el)))) && !el.closest('[data-tree-search] button'));
      for (const el of list) {
        const on = target(el); const name = nameOf(el).slice(0, 40) || el.className || el.tagName; let r = on.getBoundingClientRect();
        if (r.width < FINGER || r.height < FINGER) wrong.push(`${name} is ${Math.round(r.width)} × ${Math.round(r.height)}`);
        if (el.matches('button, summary')) for (const x of [el, ...all('span', el)]) if (x.scrollWidth > x.clientWidth + 1 && w.getComputedStyle(x).overflowX !== 'visible' && w.getComputedStyle(x).display !== 'inline') { wrong.push(`${name} is cut off`); break; }
        if (!hits(on)) { on.scrollIntoView({ block: 'center', inline: 'center' }); r = on.getBoundingClientRect(); if (!hits(on)) wrong.push(`${name} cannot be reached: ${coverOf(on)}`); }
      }
      for (const p of a11y.audit(box)) wrong.push(`${p.rule}: ${p.element}`);
      w.scrollTo(0, y); for (const x of toasts) x.style.visibility = '';
      log(`${where}: ${list.length} controls${wrong.length ? ', WRONG ' + wrong.join(', ') : ''}`);
      if (wrong.length) part.failed.push(`${where}: ${Array.from(new Set(wrong)).join(', ')}`);
    }
    /** The keyboard comes up for each field: the field is then between the page's head and the keyboard. */
    async function keyboard(where) {
      const box = front(); const fields = all('textarea, input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]):not([type="file"])', box).filter(seen); const wrong = [];
      const toasts = all('.dm-toasts', doc()); for (const x of toasts) x.style.visibility = 'hidden';
      for (const field of fields) {
        let el = field; const name = nameOf(el);
        await reach(el); el.focus({ preventScroll: true });
        frame.style.height = (height - KEYBOARD) + 'px'; await until(() => win().innerHeight === height - KEYBOARD, 3000, 'the keyboard'); await wait(60);
        // A slow machine sends the page's resize late: the field has a moment to come into view.
        for (let i = 0; i < 30 && el.getBoundingClientRect().bottom > win().innerHeight + 1; i++) await wait(50);
        // Drawn anew meanwhile, the page puts the focus in the same field of the new drawing: that is the one the person writes in.
        const now = doc().activeElement; if (!el.isConnected && now && now.matches('input, textarea') && nameOf(now) === name) el = now;
        const r = el.getBoundingClientRect(); const head = box === root() ? root().querySelector('.dm-m-head').getBoundingClientRect().bottom : 0;
        if (r.top < head - 1 || r.bottom > win().innerHeight + 1 || doc().activeElement !== el) wrong.push(`${nameOf(el) || el.type} at ${Math.round(r.top)}–${Math.round(r.bottom)} of ${head}–${win().innerHeight}`);
        else if (!hits(el)) wrong.push(`${nameOf(el)} is ${coverOf(el)}`);
        frame.style.height = height + 'px'; await until(() => win().innerHeight === height, 3000, 'the keyboard gone'); await wait(20);
      }
      for (const x of toasts) x.style.visibility = '';
      if (wrong.length) part.failed.push(`${where}, behind the keyboard: ${wrong.join(', ')}`); else log(`${where}: ${fields.length} fields above the keyboard`);
    }
    /** What the app has just said. */
    const said = (text, ms = 5000) => until(() => all('.dm-toast', doc()).some((x) => squash(x.textContent).includes(squash(text))), ms, `"${text}" to be said (${all('.dm-toast', doc()).map((x) => squash(x.textContent)).join(' | ')})`);
    /** One part of the walk; a part that fails is told, and the walk goes on unless the rest needs it. */
    async function step(what, fn, needed = false) {
      part.name = what; const t0 = performance.now();
      try { await fn(); log(`done, ${Math.round(performance.now() - t0)} ms`); } catch (err) {
        part.failed.push(`${what}: ${(err && err.message) || err}`); log('FAILED ' + ((err && err.message) || err));
        if (frame) for (let i = 0; i < 3 && dialogEl(); i++) dialogEl().close();
        if (needed) end();
      }
    }
    function end() { if (part.failed.length) throw new Error(`${part.failed.length} fault(s): ${part.failed.join(' ;; ').slice(0, 3500)}`); }
    return { open, close, camera, press, click, find, type, leave, choose, drag, look, keyboard, said, step, end, log, all, front, dialogEl, menuEl, app: () => app, win, doc, root, at: (name) => app && app.state.screen === name };
  }

  /** The control points, the checklist and the photo round, and the table the inspection is for. */
  function formsOf(tag) {
    const field = (name, type, label, more) => Object.assign({ name, type, label }, more || {});
    const storey = { name: 'Plan 1', floor: 0, box: [0, 0, 10, 8], walls: [0, 0, 10, 0, 10, 0, 10, 8, 10, 8, 0, 8, 0, 8, 0, 0], rooms: [{ id: 1, name: 'Kök', tris: [0, 0, 10, 0, 10, 8, 0, 0, 10, 8, 0, 8], outline: [0, 0, 10, 0, 10, 0, 10, 8, 10, 8, 0, 8, 0, 8, 0, 0], z: [0, 2.5] }] };
    const upper = Object.assign({}, storey, { name: 'Plan 2', floor: 3, rooms: [] });
    const long = 'Grundläggning och dränering enligt geoteknisk undersökning före gjutning av platta, ';
    const points = ['norra delen', 'södra delen', 'trapphuset'].map((x, i) => ({ guid: `0MobilPunkt0000${tag}${i}0`.padEnd(22, '0').slice(0, 22), title: long + x, stage: i < 2 ? 'Grund' : 'Stomme', kindLabel: 'Egenkontroll', who: 'Kontrollansvarig', due: '2026-12-01', requirement: 'Fyllningen är packad', method: 'Okulärt och med mätning' }));
    const elements = ['Ytterdörr mot gården i entréplanet', 'Dörr till förrådet', 'Fönster i köket'].map((name, i) => ({ guid: `0MobilDel000000${tag}${i}`.padEnd(22, '0').slice(0, 22), typ: i < 2 ? 'IfcDoor' : 'IfcWindow', name, storey: 'Plan 1', marks: ['D-10' + i] }));
    const options = (list) => ({ options: list.map(([value, label]) => ({ value, label })) });
    return {
      points, elements,
      photo: { id: 'mresa_foto_' + tag, title: 'Fotorunda i kvarteret', datasetId: 'x', datasetName: 'x', instructions: 'Gå runt varje våning och fotografera det som avviker.', position: 'required', photo: 'required', maxPhotos: 3, photoMaxSide: 800, photoModel: { id: 'm', name: 'Huset' }, plans: { version: 1, cut: 1.2, north: { rotation: 0, from: 'model' }, storeys: [storey, upper] }, rules: [],
        fields: [field('rubrik', 'text', 'Rubrik', { required: true }), field('antal', 'integer', 'Antal'), field('matt', 'number', 'Mått'), field('dag', 'date', 'Dag'), field('klart', 'boolean', 'Åtgärdat'), field('slag', 'text', 'Slag', options([['fukt', 'Fuktskada'], ['spricka', 'Spricka']])), field('anteckning', 'text', 'Anteckning', { long: true })] },
      check: { id: 'mresa_check_' + tag, title: 'Checklista för dörrar och fönster', datasetId: 'y', datasetName: 'y', position: 'off', photo: 'optional', maxPhotos: 2, rules: [],
        fields: ['globalid', 'objekt', 'klass', 'plan', 'kontroll'].map((name) => field(name, 'text', name)).concat([field('resultat', 'text', 'Resultat', options([['ok', 'OK'], ['avvikelse', 'Avvikelse'], ['ej_aktuellt', 'Ej aktuellt']])), field('anmarkning', 'text', 'Anmärkning', { long: true }), field('status', 'text', 'Status', options([['installed', 'Monterad']]))]),
        checklist: { modelId: 'm', name: 'Huset', lists: { IfcDoor: ['Går den att öppna?', 'Är karmen tätad runt om?'], IfcWindow: ['Är rutan hel?'] }, codes: [{ code: 'installed', title: 'Monterad' }], elements } },
      plan: { id: 'mresa_plan_' + tag, title: 'Kontrollplan för grunden', datasetId: 'z', datasetName: 'z', position: 'optional', photo: 'optional', maxPhotos: 2, rules: [], controlPlan: { guid: 'p', points },
        fields: [field('punkt', 'text', 'Kontrollpunkt', Object.assign({ required: true }, options(points.map((x) => [x.guid, x.title])))), field('resultat', 'text', 'Resultat', Object.assign({ required: true }, options([['ok', 'OK'], ['avvikelse', 'Avvikelse']]))), field('notering', 'text', 'Notering', { long: true })] },
    };
  }

  async function walk(assert, width, height) {
    await D.ensure(['mobile', 'field', 'families']);
    const p = phoneOf(width, height); const tag = String(width);
    const p2p = D.require('platform/p2p'); const fieldForm = D.require('data/field-form'); const collect = D.require('data/field-collect'); const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb'); const mobile = D.require('mobile/app'); const zip = D.require('platform/storage/zip');
    const { photo, check, plan, points, elements } = formsOf(tag); const forms = [photo, check, plan]; const ids = forms.map((f) => f.id); const made = /** @type {string[]} */ ([]);
    const peers = new Set((await p2p.peers()).map((x) => x.id)); const owner = await p2p.identity(); let computer = /** @type {any} */ (null);
    for (const b of await mobile.listBundles()) await mobile.removeBundle(b.id);
    await idb.deleteSetting('mobile.queue').catch(() => {});
    const app = () => p.app(); const rows = () => app().field.rows; const line = (name) => p.click(name, true);
    const got = /** @type {any[]} */ ([]);
    /** The computer shows its code, the phone gets it (pasted, as from a camera) and they are paired. */
    const connect = async (paste) => {
      computer = p2p.offer(); computer.on('item', (x) => got.push(x)); await until(() => computer.offerPayload, 10000, 'the computer\'s code');
      if (paste) { await p.click(t('mobile.paste')); await until(p.dialogEl, 3000, 'where the code is pasted'); await p.look('klistra in kod'); await p.keyboard('klistra in kod'); await p.type('input', computer.offerPayload); await p.press(p.all('.dm-dialog-actions dm-button button', p.dialogEl()).pop()); } else await app().connectTo(computer.offerPayload);
      const session = await until(() => { const s = app().state.session; return s && s.answerCode ? s : null; }, 10000, 'the phone\'s code');
      if (paste) await p.look('telefonens kod');
      computer.on('offer', (o) => o.accept());
      await computer.acceptAnswer(session.answerCode);
      await until(() => computer.state === 'connected' && session.state === 'connected' && computer.peerInfo && session.peerInfo, 15000, 'the connection');
    };
    const apart = async () => { if (computer) computer.close(); computer = null; };
    const rowsOf = async (id, cols) => { const r = await (await datasets.ensureOpen(id)).engine.exec(`select ${cols} from data order by rowid`); return r[0] ? r[0].values : []; };
    let table = /** @type {any} */ (null); let pack = /** @type {any} */ (null);
    try {
      table = await datasets.create({ name: 'Slutbesiktning', columns: [{ name: 'rum', type: 'text' }, { name: 'antal', type: 'integer' }, { name: 'anteckning', type: 'text' }], rows: [['Kök', 3, ''], ['Hall', 1, '']] }); made.push(table.id);
      pack = await collect.packageForm(table.id, Object.assign(await collect.formFor(table.id), { title: 'Slutbesiktning av lägenheten', prefill: true, position: 'off', photo: 'optional' })); ids.push(pack.form.id);
      await p.step('startsidan', async () => {
        await p.open(); await p.look('tom startsida');
        await p.click(t('mobile.settings')); await until(() => p.at('settings'), 3000, 'the settings');
        await p.look('inställningar'); await p.keyboard('inställningar');
        await p.type('[data-mobile-name]', 'Provmobilen ' + tag); await p.click(t('common.save')); await p.said(t('mobile.name.saved'));
        assert.equal((await p2p.identity()).name, 'Provmobilen ' + tag, 'the name kept');
        await p.click(t('mobile.back')); await until(() => p.at('start'), 3000, 'the start page');
      }, true);

      await p.step('ta emot från datorn', async () => {
        await connect(true); await p.look('ansluten');
        const packs = []; for (const form of forms) packs.push(await fieldForm.packForm(form));
        const ds = await datasets.create({ name: 'Mätpunkter', columns: [{ name: 'punkt', type: 'text' }, { name: 'antal', type: 'integer' }, { name: 'beskrivning', type: 'text' }], rows: Array.from({ length: 70 }, (_x, i) => ['P' + (i + 1), i, 'En lång beskrivning av punkten som inte ryms på en rad, nummer ' + (i + 1)]) }); made.push(ds.id);
        const parts = { 'manifest.json': JSON.stringify({ app: 'Dataspatium', kind: 'bundle', format: 2, name: 'Underlag till besiktningen', author: 'Datorn', message: 'Läs före rundan', datasets: [{ id: ds.id, kind: 'table', name: 'Mätpunkter i kvarteret', rowCount: 70, columnCount: 3, file: 'datasets/m.sqlite', folder: 'Mätningar' }] }), 'datasets/m.sqlite': new Uint8Array(await datasets.exportBytes(ds.id)) };
        const sending = computer.send(packs.concat([pack]).map((x) => ({ name: x.name, type: 'application/zip', data: x.blob, kind: 'field-form' })).concat([{ name: 'underlag.dataspatium.zip', type: 'application/zip', data: await zip.createZip(parts), kind: 'bundle' }]));
        await until(p.dialogEl, 8000, 'the question'); await p.look('frågan om att ta emot'); await p.click(t('mobile.incoming.accept'));
        assert.equal((await sending).confirmed.length, 5, 'all received');
        await until(() => app().field.forms().length === 4 && app().state.bundles.length === 5, 8000, 'the forms kept').catch((err) => { throw new Error(`${err.message}: ${app().state.bundles.map((b) => b.name).join(', ')}`); }); await p.look('mottaget');
        await apart(); await until(() => app().state.session && app().state.session.state !== 'connected', 8000, 'the end told'); await p.look('frånkopplad');
        await p.click(t('mobile.back')); await until(() => p.at('start'), 3000, 'the start page'); await wait(150); await p.look('startsidan med formulär och paket');
        assert.ok(p.find(photo.title, true) && p.find(check.title, true) && p.find(plan.title, true) && p.find('Slutbesiktning av lägenheten', true), 'the forms by name');
      }, true);

      await p.step('foto med märke', async () => {
        await line(photo.title); await until(() => p.at('field'), 3000, 'the form'); await p.look('formuläret');
        await p.click(t('field.row.add')); await until(() => p.at('fieldrow'), 3000, 'the row'); await wait(150); assert.ok(p.win().scrollY < 2, 'from its top');
        await p.look('ny rad'); await p.keyboard('ny rad');
        await p.click(t('common.save')); await p.said(t('field.err.fix'));
        const first = await until(() => p.all('.dm-field-error').find((e) => !e.hidden && e.textContent), 3000, 'what is missing said'); const r = first.getBoundingClientRect(); assert.ok(r.top > 52 && r.bottom < p.win().innerHeight, 'and in sight: ' + Math.round(r.top));
        const drawing = p.root().querySelector('svg[data-photo-m-plan]'); const box = drawing.getBoundingClientRect(); assert.ok(box.width >= 250 && box.height >= 150, `a drawing to put a finger on: ${Math.round(box.width)} × ${Math.round(box.height)}`);
        await p.drag(drawing, 60); const place = app().field.edit.place; assert.ok(place && Math.abs(place.x - 5) < 0.8 && Math.abs(place.heading - 90) < 4, 'placed and aimed in one stroke: ' + JSON.stringify(place));
        const c = document.createElement('canvas'); c.width = 1200; c.height = 900; /** @type {any} */ (c.getContext('2d')).fillRect(100, 100, 500, 500);
        const jpg = /** @type {any} */ (await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.9)));
        await app().field.addPhotos([new (p.win().File)([jpg], 'IMG.jpg', { type: 'image/jpeg' })]);
        await until(() => p.root().querySelector('.dm-m-photo img'), 3000, 'the photo shown'); await p.look('rad med foto och märke');
        await p.type('[data-field="antal"]', 'tre'); await p.leave(); await until(() => p.all('.dm-field-error').some((e) => !e.hidden && e.textContent.includes(t('field.err.number'))), 3000, 'a word is no number');
        await p.type('[data-field="antal"]', '3'); await p.type('[data-field="rubrik"]', 'Fukt vid fönstret'); await p.type('[data-field="anteckning"]', 'Syns bara i regn'); await p.leave(); await p.choose('[data-field="slag"]', 'fukt');
        await wait(200);
      });

      await p.step('raden finns kvar när sidan har stängts', async () => {
        await p.open(); await p.look('startsidan med en påbörjad rad');
        assert.ok(squash(p.root().textContent).includes(t('field.form.begun')), 'told on the start page');
        await line(photo.title); await until(() => p.at('field'), 3000, 'the form'); await p.look('formuläret med en påbörjad rad');
        // Another row does not take the place of the one begun without asking.
        await p.click(t('field.row.add')); await until(p.dialogEl, 3000, 'the question'); await p.look('frågan om utkastet'); await p.click(t('common.cancel')); await wait(60); assert.ok(p.at('field') && app().field.draft, 'still there');
        await p.click(t('field.draft.resume')); await until(() => p.at('fieldrow') && p.root().querySelector('.dm-m-photo img'), 5000, 'the row with its photo');
        assert.equal(p.root().querySelector('[data-field="rubrik"] input').value, 'Fukt vid fönstret'); assert.equal(p.root().querySelector('[data-field="anteckning"] textarea').value, 'Syns bara i regn'); assert.ok(app().field.edit.place, 'and its place');
        await p.click(t('common.save')); await until(() => p.at('field') && rows().length === 1, 5000, 'kept'); await p.said(t('field.row.saved')); await p.look('formuläret med en rad');
        await p.win().history.back(); await until(() => p.at('start'), 5000, 'the phone\'s own Back');
      });

      await p.step('checklistan', async () => {
        await line(check.title); await until(() => p.at('field'), 3000, 'the form'); await p.look('byggdelarna'); await p.keyboard('byggdelarna');
        await p.type('[data-site-search]', 'finns inte'); assert.ok(!p.all('[data-site-element]').length && p.all('[role="status"]').some((x) => !x.hidden && squash(x.textContent) === squash(t('sitecheck.m.none'))), 'told that nothing fits');
        // The mark on the label, typed.
        await p.type('[data-site-search]', 'd-101'); const left = p.all('[data-site-element]'); assert.ok(left.length === 1 && left[0].getAttribute('data-site-element') === elements[1].guid, 'found by its mark');
        await p.press(left[0]); await until(() => p.root().querySelector(`[data-site-open="${elements[1].guid}"]`), 3000, 'its questions'); await p.look('byggdelens frågor');
        await p.press(p.root().querySelector('[data-site-result="ok"] button')); await until(() => rows().length === 1, 3000, 'the answer'); await until(() => p.root().querySelector('[data-site-answer="ok"]'), 3000, 'the answer shown');
        await p.press(p.all('[data-site-result="avvikelse"] button')[1]); await until(() => p.at('fieldrow'), 3000, 'the row of the deviation'); await p.look('avvikelsen'); await p.keyboard('avvikelsen');
        await p.type('[data-field="anmarkning"]', 'Glipa vid golvet'); await p.leave(); await p.click(t('common.save')); await until(() => p.root().querySelector('[data-site-open]') && squash(p.root().textContent).includes('Glipa vid golvet'), 4000, 'back at the element with the note');
        await p.choose('[data-site-status]', 'installed'); await until(() => rows().length === 3, 3000, 'the status');
        p.win().history.back(); await until(() => !p.root().querySelector('[data-site-open]') && p.at('field'), 5000, 'one step back'); assert.ok(!p.root().querySelector('[data-site-search]') || p.root().querySelector('[data-site-search] input').value === 'd-101', 'the search as it was left');
      });

      await p.step('byggdelen med kameran', async () => {
        if (!app().canScan() || typeof HTMLCanvasElement.prototype.captureStream !== 'function') { p.log('no camera in this browser'); return; }
        await p.type('[data-site-search]', '');
        const scan = async (code) => { p.camera.code = code; await p.click(t('sitecheck.m.scan')); };
        await scan(elements[0].marks[0]); await until(() => p.root().querySelector('.dm-m-video') || p.root().querySelector('[data-site-open]'), 8000, 'the camera'); if (p.root().querySelector('.dm-m-video')) await p.look('kameran');
        await until(() => p.root().querySelector(`[data-site-open="${elements[0].guid}"]`), 12000, 'the element of the mark'); await p.click(t('mobile.back')); await wait(60);
        await scan('https://exempel.se/#/bearbeta/x%3Felement=' + elements[2].guid); await until(() => p.root().querySelector(`[data-site-open="${elements[2].guid}"]`), 12000, 'the element of the link'); await p.click(t('mobile.back')); await wait(60);
        await scan('D-999'); await p.said(t('sitecheck.m.unknown'), 12000); assert.ok(p.at('field') && p.root().querySelector('[data-site-elements]'), 'and the list is there again');
        p.camera.code = ''; await p.click(t('sitecheck.m.scan')); await until(() => p.root().querySelector('.dm-m-video'), 8000, 'the camera'); await p.click(t('mobile.scan.cancel')); await until(() => p.root().querySelector('[data-site-elements]'), 3000, 'Avbryt');
        p.camera.refuse = true; try { await p.click(t('sitecheck.m.scan')); await p.said(t('mobile.scan.refused')); } finally { p.camera.refuse = false; }
        await p.look('listan efter kameran');
      });
      await p.step('kontrollpunkterna', async () => {
        while (!p.at('start')) { await p.click(t('mobile.back')); await wait(150); }
        await line(plan.title); await until(() => p.at('field'), 3000, 'the form'); await p.look('kontrollpunkterna');
        for (const x of points) assert.ok(squash(p.root().querySelector(`[data-kp-point="${x.guid}"] .dm-m-item-name`).textContent) === x.title, 'the whole name');
        await p.press(p.root().querySelector(`[data-kp-point="${points[1].guid}"]`)); await until(() => p.at('fieldrow') && p.root().querySelector(`[data-kp-head="${points[1].guid}"]`), 3000, 'the point\'s row'); await p.look('kontrollpunktens rad'); await p.keyboard('kontrollpunktens rad');
        // Opened by mistake and left: nothing begun, and the next point opens without a question.
        await p.click(t('mobile.back')); await until(() => p.at('field'), 3000, 'back'); assert.ok(!app().field.draft && !p.find(t('field.draft.resume')), 'nothing begun');
        await p.press(p.root().querySelector(`[data-kp-point="${points[0].guid}"]`)); await until(() => p.at('fieldrow'), 3000, 'the other point\'s row'); assert.equal(p.root().querySelector('[data-field="punkt"] select').value, points[0].guid);
        await p.choose('[data-field="resultat"]', 'ok'); await p.click(t('common.save')); await until(() => p.at('field') && rows().length === 1, 5000, 'kept');
        assert.ok(p.root().querySelector(`[data-kp-point="${points[0].guid}"]`).textContent.includes(t('controlplan.m.rows', { n: '1' })), 'counted at its point'); await p.look('kontrollpunkterna med en rad');
        await p.click(t('mobile.back')); await until(() => p.at('start'), 3000, 'the start page'); await wait(150);
      });

      await p.step('besiktningen', async () => {
        await line('Slutbesiktning av lägenheten'); await until(() => p.at('field') && rows().length === 2, 5000, 'the rows to fill in'); await p.look('raderna att fylla i');
        await line('Kök'); await until(() => p.at('fieldrow'), 3000, 'the row'); await p.look('besiktningens rad'); await p.keyboard('besiktningens rad');
        await p.type('[data-field="antal"]', '5'); await p.type('[data-field="anteckning"]', 'Två luckor saknas'); await p.leave(); await p.click(t('common.save')); await until(() => p.at('field') && rows().some((r) => r.revision === 1), 5000, 'kept as a change');
      });

      await p.step('kön utan nät', async () => {
        const wayOut = async (name) => { await p.click(name, true); await until(() => p.at('start'), 5000, 'the start page'); await wait(150); };
        await wayOut(t('field.send', { n: '1' })); await p.look('kön');
        await line(photo.title); await until(() => p.at('field'), 3000, 'the form'); await wayOut(t('field.send', { n: '1' }));
        await line(plan.title); await until(() => p.at('field'), 3000, 'the form'); await wayOut(t('field.send', { n: '1' }));
        assert.equal(app().state.queue.length, 3);
        await p.open(); const box = await until(() => p.root().querySelector('.dm-m-queue'), 3000, 'what waits, after the page was closed');
        assert.ok(['Slutbesiktning av lägenheten', photo.title, plan.title].every((x) => squash(box.textContent).includes(x)), 'all three named: ' + squash(box.textContent)); await p.look('kön efter omstart');
        // Changed while it waits: what goes is the row as it is then.
        await line(check.title); await until(() => p.at('field'), 3000, 'the form'); await wayOut(t('field.send', { n: '3' })); assert.equal(app().state.queue.length, 4);
      });

      const forms4 = async () => { const out = []; for (const it of got.splice(0)) out.push(await fieldForm.readPackage(it.blob)); return out; };
      const antal = async () => (await rowsOf(table.id, 'antal'))[0][0];
      await p.step('till datorn', async () => {
        // Meanwhile another phone has said something else about the same row: this phone's words are kept as a conflict, not lost.
        const pre = pack.form.prefilled.find((r) => r.values.rum === 'Kök');
        const other = await fieldForm.packRows(pack.form, [Object.assign({ id: pre.id, createdAt: '2026-06-02T10:00:00.000Z', updatedAt: '2026-06-02T11:00:00.000Z', values: Object.assign({}, pre.values, { antal: 9 }), position: null, photos: [], warnings: [], prefilled: true, revision: 1 })], async () => null, { device: 'Den andra mobilen' });
        await collect.apply(await collect.plan(await fieldForm.readPackage(other.blob))); assert.equal(await antal(), 9);
        await connect(false); await until(() => got.length === 4, 20000, 'what waited to come, without a press'); await until(() => !app().state.queue.length, 8000, 'nothing waits'); await p.look('skickat');
        await until(async () => { for (const id of ids) for (const r of await idb.getSetting('mobile.field.rows.' + id, [])) if (!r.sentAt && (!r.prefilled || r.revision)) return false; return true; }, 8000, 'the rows marked as sent');
        const read = await forms4(); const of = (id) => read.find((x) => x.manifest.form.id === id);
        const row = of(photo.id).manifest.rows[0]; assert.ok(row.values.rubrik === 'Fukt vid fönstret' && row.photos.length === 1 && row.place && row.position, 'the photo with its mark');
        assert.equal(of(plan.id).manifest.rows[0].values.punkt, points[0].guid);
        assert.deepEqual(of(check.id).manifest.rows.map((r) => r.values.resultat || r.values.status).sort(), ['avvikelse', 'installed', 'ok']);
        const res = await collect.plan(of(pack.form.id)); assert.equal(res.conflicts.length, 1, 'a conflict'); await collect.apply(res);
        assert.equal(await antal(), 9, 'the table keeps its value'); const kept = (await datasets.ensureOpen(table.id)).meta.field.conflicts; assert.ok(kept.length === 1 && kept[0].device === 'Provmobilen ' + tag && kept[0].values.antal === 5, 'the phone\'s is kept beside it');
        assert.ok(await collect.settle(table.id, { id: pre.id, device: 'Provmobilen ' + tag }, true)); assert.equal(await antal(), 5, 'and can be taken');
      });

      await p.step('skicka igen', async () => {
        await p.click(t('mobile.back')); await until(() => p.at('start'), 3000, 'the start page'); await wait(150); await apart();
        await line('Slutbesiktning av lägenheten'); await until(() => p.at('field'), 3000, 'the form'); await p.look('formuläret när allt är skickat');
        await p.click(t('field.send.again')); await until(() => p.at('start') && app().state.queue.length === 1, 3000, 'waiting');
        await p.open(); await until(() => app().state.queue.length === 1, 3000, 'still waiting after the page was closed');
        await connect(false); await until(() => got.length === 1, 20000, 'the rows again'); await until(() => !app().state.queue.length, 8000, 'nothing waits');
        const res = await collect.plan((await forms4())[0]); assert.deepEqual([res.updates.length, res.conflicts.length, (res.rows || []).length], [0, 0, 0], 'nothing twice');
        await apart(); await p.click(t('mobile.back')); await until(() => p.at('start'), 3000, 'the start page'); await wait(150);
        // What was sent goes from the phone, after a question.
        await line(photo.title); await until(() => p.at('field'), 3000, 'the form'); await p.click(t('field.clear', { n: '1' })); await until(p.dialogEl, 3000, 'the question'); await p.look('frågan om att rensa'); await p.press(p.all('.dm-dialog-actions dm-button button', p.dialogEl()).pop()); await until(() => !rows().length, 3000, 'cleared');
        await p.click(t('field.form.more')); await p.look('formulärets fler val'); await p.click(t('mobile.back')); await until(() => p.at('start'), 3000, 'the start page'); await wait(150);
      });

      await p.step('paketet och tabellen', async () => {
        const bundle = app().state.bundles.find((b) => b.kind === 'bundle');
        await p.press(p.root().querySelector(`[data-actions="${bundle.id}"] button`)); await until(p.menuEl, 3000, 'the menu'); await p.look('paketets meny'); await p.press(p.all('[data-menu-item], [role="menuitem"]', p.menuEl())[0]);
        await until(() => p.at('bundle'), 3000, 'the bundle'); await p.look('paketet');
        await p.press(p.root().querySelector('[data-dataset] > [data-part="main"]') || p.root().querySelector('[data-dataset]')); await until(() => p.at('dataset') && p.all('.dm-m-table tbody tr').length === 50, 8000, 'the rows'); await p.look('tabellen'); await p.keyboard('tabellen');
        await p.type('[data-mobile-filter]', 'P7'); await until(() => p.all('.dm-m-table tbody tr').length === 2, 5000, 'the filter'); await wait(60);
        const box = p.root().querySelector('[data-mobile-filter] input'); assert.ok(p.doc().activeElement === box && box.value === 'P7', 'the field keeps the focus and what was typed');
        await p.type('[data-mobile-filter]', 'finns inte'); await until(() => !p.all('.dm-m-table tbody tr').length, 5000, 'no rows'); await p.look('tabellen utan träff');
        await p.type('[data-mobile-filter]', ''); await until(() => p.all('.dm-m-table tbody tr').length === 50, 5000, 'all rows'); await p.click(t('mobile.next')); await until(() => p.all('.dm-m-table tbody tr').length === 20, 5000, 'the next page');
        await p.click(t('mobile.back')); await until(() => p.at('bundle'), 3000, 'the bundle'); await p.click(t('mobile.back')); await until(() => p.at('start'), 3000, 'the start page');
      });
      p.end();
    } finally {
      await apart(); await p.close();
      for (const id of ids) {
        for (const r of (await idb.getSetting('mobile.field.rows.' + id, [])) || []) for (const x of r.photos || []) await idb.deleteBlob('mfield:' + x.name).catch(() => {});
        for (const key of ['rows', 'draft', 'seeded']) await idb.deleteSetting(`mobile.field.${key}.${id}`).catch(() => {});
      }
      await idb.deleteSetting('mobile.queue').catch(() => {});
      for (const b of await mobile.listBundles()) await mobile.removeBundle(b.id);
      for (const x of await p2p.peers()) if (!peers.has(x.id)) await p2p.forget(x.id);
      await p2p.setDeviceName(owner.name);
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }

  test('mobile: the start page stands where it was left after the way back, and a message moves off its buttons', async (assert) => {
    const p = phoneOf(360, 420); const notes = [];
    try {
      await p.open(); const w = p.win(); assert.equal(w.history.scrollRestoration, 'manual', 'the app moves the page itself');
      const last = () => p.all('button').filter((x) => x.getBoundingClientRect().height > 0).pop();
      const round = async () => {
        await until(() => p.at('start'), 3000, 'the start page'); await wait(200); w.scrollTo(0, 100000); await wait(60); const left = w.scrollY; assert.ok(left > 60, 'a page to scroll: ' + left);
        p.app().go('settings'); await wait(200); assert.ok(w.scrollY < 2, 'from its top'); p.app().back(); const seen = [];
        for (let i = 0; i < 20; i++) { seen.push(Math.round(w.scrollY)); await wait(30); }
        return { left: Math.round(left), seen: Array.from(new Set(seen)) };
      };
      w.history.scrollRestoration = 'auto'; notes.push('the browser: ' + JSON.stringify(await round()));
      w.history.scrollRestoration = 'manual'; const own = await round(); notes.push('the app: ' + JSON.stringify(own));
      assert.deepEqual(own.seen, [own.left], 'never moved');
      // A message at the window's foot, chosen for the screen before, does not stay over what is there on the next.
      const { toast } = w.Dataspatium.require('ui/overlays'); p.app().go('settings'); await wait(100);
      toast.show('Sparat', { timeout: 0 }); const box = p.doc().querySelector('.dm-toasts'); box.setAttribute('data-foot', '');
      p.app().back(); await until(() => p.at('start'), 3000, 'the start page'); await wait(200); w.scrollTo(0, 100000);
      const a = box.getBoundingClientRect(); const b = last().getBoundingClientRect(); notes.push(`message ${Math.round(a.top)}–${Math.round(a.bottom)}, the last button ${Math.round(b.top)}–${Math.round(b.bottom)}`);
      assert.ok(a.bottom <= b.top || b.bottom <= a.top, notes.join('; '));
      // An error stands until it is closed (G1): at either end of the page, where no scroll helps, the first and the last button are free of it.
      toast.show('Kunde inte läsa filen: den är tom.', { kind: 'error' }); const main = p.doc().querySelector('.dm-m-main'); const free = (/** @type {any} */ x) => { const c = box.getBoundingClientRect(); const d = x.getBoundingClientRect(); return c.bottom <= d.top || d.bottom <= c.top; };
      for (const foot of [true, false]) {
        // The page is scrolled there from its other end: where it stands already, nothing moves and nothing is chosen anew.
        w.scrollTo(0, 0); await wait(200); box.toggleAttribute('data-foot', foot); w.scrollTo(0, 100000); await wait(400); assert.ok(free(last()), `the last button, from the ${foot ? 'foot' : 'top'}`);
        box.toggleAttribute('data-foot', foot); w.scrollTo(0, 0); await wait(400); const first = p.all('button', main).filter((/** @type {any} */ x) => x.getBoundingClientRect().height > 0)[0]; assert.ok(free(first), `the first button, from the ${foot ? 'foot' : 'top'}`);
      }
      return notes.join('; ');
    } finally { p.close(); }
  }, 60000);
  test('journey: a remark on the plan with a finger, on the phone\'s own page, from the form to the BCF file', async (assert) => {
    await D.ensure(['mobile', 'field', 'families']);
    const p = phoneOf(360, 740, true); const handoff = D.require('platform/storage/handoff'); const bcfXml = D.require('data/bcf-xml'); const idb = D.require('platform/storage/idb'); const mobile = D.require('mobile/app');
    const G = (n) => ('0Anm' + n).padEnd(22, '0'); const lines = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0];
    const wall = { g: G('Vagg'), t: 'IfcWall', n: 'Mellanvägg', b: [0, 3.8, 10, 4.2], l: lines(0, 3.8, 10, 4.2) };
    const room = { g: G('Rum'), n: 'Kök', tris: [0, 0, 10, 0, 10, 3.8, 0, 0, 10, 3.8, 0, 3.8], outline: lines(0, 0, 10, 3.8) };
    const plans = { version: 1, cut: 1.2, short: true, storeys: [{ name: 'Plan 1', guid: G('Plan'), floor: 0, box: [0, 0, 10, 8], elements: [wall], rooms: [room], over: { total: 6200, left: 1200, boxed: 0 } }] };
    const form = { id: 'mresa_anm', title: 'Anmärkningar på Provhuset', datasetId: '', datasetName: '', position: 'off', photo: 'optional', maxPhotos: 5, photoMaxSide: 1500, rules: [], leftToComputer: [],
      fields: [{ name: 'anmarkning', type: 'text', label: 'Anmärkning', long: true, required: true, options: [] }], remarks: { modelId: 'm', name: 'Provhuset', header: [], plans } };
    const clear = async () => {
      for (const r of (await idb.getSetting('mobile.field.rows.' + form.id, [])) || []) for (const x of r.photos || []) await idb.deleteBlob('mfield:' + x.name).catch(() => {});
      for (const key of ['rows', 'draft', 'seeded']) await idb.deleteSetting(`mobile.field.${key}.${form.id}`).catch(() => {});
      for (const b of await mobile.listBundles()) await mobile.removeBundle(b.id);
      for (const box of ['mobile', 'app']) await handoff.clear(box);
    };
    const out = async () => {
      await p.click(t('field.local')); await until(p.dialogEl, 5000, 'the review'); assert.ok(p.dialogEl().querySelector('[data-review-issue-texts]') && p.dialogEl().querySelector('[data-review-issue-photo]'), 'the texts and the photo are asked about');
      await p.look('granskningen'); await p.press(p.all('.dm-dialog-actions dm-button button', p.dialogEl()).pop());
      const item = await until(async () => (await handoff.list('app'))[0], 10000, 'the file for the app'); assert.ok(/\.bcfzip$/.test(item.name), item.name);
      const read = await bcfXml.read(new Uint8Array(await (await handoff.blobOf('app', item)).arrayBuffer())); await handoff.clear('app'); return read;
    };
    try {
      await clear();
      const pack = await D.require('data/field-form').packForm(form); await handoff.put('mobile', pack.blob, pack.name, { kind: 'field-form', label: form.title });
      await p.step('formuläret kommer in', async () => {
        await p.open(); const own = p.win().Dataspatium;
        assert.ok(own.has('mobile/remark') && !own.has('data/remark-form') && !own.has('ui/modes/kontrollera'), 'the phone\'s own list, not the app\'s');
        p.log(location.protocol === 'file:' ? 'the page as written' : 'the page itself: ' + p.win().location.pathname);
        await p.click(form.title, true); await until(() => p.at('field') && p.root().querySelector('svg[data-remark-plan]'), 5000, 'the plan'); await p.look('planen');
        assert.ok(squash(p.root().querySelector('[data-remark-over]').textContent).includes('6'), 'told that the storey has more than the plan');
      }, true);
      await p.step('tryck, foto och text', async () => {
        await p.press(p.root().querySelector('svg[data-remark-plan]')); await until(() => p.at('fieldrow') && p.app().field.edit && p.app().field.edit.place, 5000, 'the remark');
        assert.equal(p.app().field.edit.place.guid, wall.g, 'the wall under the finger'); await p.look('anmärkningen');
        const c = document.createElement('canvas'); c.width = 800; c.height = 600; /** @type {any} */ (c.getContext('2d')).fillRect(50, 50, 300, 300);
        const jpg = /** @type {any} */ (await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.9)));
        await p.app().field.addPhotos([new (p.win().File)([jpg], 'IMG.jpg', { type: 'image/jpeg' })]); await until(() => p.root().querySelector('.dm-m-photo img'), 5000, 'the photo');
        await p.type('[data-field="anmarkning"]', 'Spricka vid dörren, ring 070-123 45 67'); await p.leave(); await p.click(t('common.save'));
        await until(() => p.at('field') && p.app().field.rows.length === 1 && p.root().querySelector('[data-remark-pin]'), 5000, 'kept, and on the plan'); await p.look('planen med en anmärkning');
      }, true);
      await p.step('ut som BCF, ändrad och ut igen', async () => {
        const first = await out(); const [topic] = first.topics;
        assert.ok(first.topics.length === 1 && topic.title.startsWith('Mellanvägg: Spricka vid dörren') && !JSON.stringify(first.topics).includes('123 45 67'), JSON.stringify(first.topics));
        assert.ok(first.components.length === 2 && first.components.every((x) => x.ifc_guid === wall.g) && first.snapshots.length === 2, JSON.stringify([first.components, first.snapshots.length]));
        await until(() => p.app().field.rows[0].sentAt, 5000, 'marked as sent');
        await p.press(await until(() => p.all('.dm-m-list button').find((x) => squash(x.textContent).includes('Spricka vid dörren')), 5000, 'the remark in the list'));
        await until(() => p.at('fieldrow'), 5000, 'the remark again'); await p.type('[data-field="anmarkning"]', 'Sprickan är längre, ring 070-123 45 67'); await p.leave(); await p.click(t('common.save')); await until(() => p.at('field') && !p.app().field.rows[0].sentAt, 5000, 'to be sent again');
        // What is told when the phone is ready without a network comes when it comes: nothing under the finger may move for it.
        const local = () => p.all('button').find((x) => squash(x.textContent) === squash(t('field.local'))); const { field } = p.app(); const told = field.offline;
        local().scrollIntoView({ block: 'center' }); await wait(30); const old = local(); const top = old.getBoundingClientRect().top;
        for (const state of [null, 'ready', 'pending']) { field.offline = state; p.app().render(); assert.ok(local() !== old && Math.abs(local().getBoundingClientRect().top - top) <= 1, `the button stays where it was at ${state}: ${top} → ${local().getBoundingClientRect().top}`); }
        field.offline = told; p.app().render();
        p.win().scrollTo(0, 0); await wait(30); const pressed = p.press(local()); p.app().render(); await pressed; await until(p.dialogEl, 5000, 'the review, though the page was drawn anew under the finger');
        p.dialogEl().dispatchEvent(new (p.win().Event)('cancel', { cancelable: true })); await until(() => !p.dialogEl(), 5000, 'the review closed');
        const again = await out();
        assert.ok(again.topics[0].guid === topic.guid && again.topics[0].title.includes('Sprickan är längre') && again.topics[0].modified_date, 'the same topic, changed: ' + JSON.stringify(again.topics[0]));
        assert.deepEqual(again.viewpoints.map((x) => x.guid), first.viewpoints.map((x) => x.guid), 'with the same pictures');
      });
      p.end();
      return 'ok';
    } finally { await p.close(); await clear(); }
  }, 180000);
  test('journey: Dataspatium Mobil with a finger from the first start to the computer and back, 360 × 740', (assert) => walk(assert, 360, 740), 240000);
  test('journey: Dataspatium Mobil with a finger from the first start to the computer and back, 412 × 915', (assert) => walk(assert, 412, 915), 240000);
})();
