// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What of an old plan's pages goes to the person's AI service, gone through before anything is sent (P-1058, data/plan-ai-read): each page
 * as the very copy that would leave, with names, signatures and all that was not surely read held back from the start. The person holds back more
 * or shows more, line by line or with a box drawn on the page, leaves pages out, and has to have seen every page that goes. Nothing is
 * asked of the network here but the parts that read text on this computer, after their own consent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-ai-read', ['ui/base', 'ui/basic', 'ai/providers', 'ui/bearbeta/ai-providers', 'data/plan-ai-read', 'data/plan-reading', 'data/plan-scan', 'data/share-scan', 'platform/storage/idb'], (base, basic, providers, aiProviders, asking, reading, scan, shareScan, idb) => {
    const { h, t, i18n, replace } = base; const LAST = 'ai.lastProvider';
    const pictureOf = (canvas) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('canvas'))), 'image/png'));
    const hostOf = (p) => { try { return new URL(p.baseUrl).host || p.baseUrl; } catch (_e) { return String(p.baseUrl); } };

    /**
     * @param {any} ctx shell context @param {{places: any[], text?: string, read: (picture: Blob) => Promise<any>}} o places: the pages, as data/plan-scan has them, or for a written document one of kind 'text'; read: how a picture's words are read on this computer
     * @returns {Promise<{provider: any, pages: any[]}|null>} what data/plan-ai-read `ask` takes, null when the person let it be
     */
    async function open(ctx, o) {
      const { ui } = ctx; const list = await providers.list(); const last = await idb.getSetting(LAST, ''); const pages = o.places.slice(0, asking.PAGES).map((place) => ({ place, ready: false, lines: /** @type {any[]} */ ([]), drawn: /** @type {any[]} */ ([]), whole: false, out: false, seen: false, sheet: /** @type {any} */ (null), error: '' }));
      const s = { all: list, provider: list.find((p) => p.id === last) || list[0] || null, n: 0, show: false, from: /** @type {number[]|null} */ (null), box: /** @type {number[]|null} */ (null), text: false, note: '' }; let gone = false; const vocab = await asking.known();
      const el = h('div', { class: 'dm-stack', 'data-planai': String(pages.length) }); const fail = (err) => { s.note = String((err && err.message) || err); draw(); }; const keys = aiProviders.keyWatch(() => s.provider, () => { s.note = ''; draw(); });
      /** What goes has another form now: every page is to be seen again. */
      const again = () => { for (const p of pages) p.seen = false; };
      const page = () => pages[s.n]; const drawable = (p) => !!p.sheet; const pictured = (p) => drawable(p) && !s.text && providers.seesImages(s.provider);
      const button = (id, icon, on, more = {}) => basic.button(Object.assign({ label: t('planai.' + id), icon, size: 'sm', title: t('planai.' + id), ['data-planai-' + id]: '', onClick: on }, more)); const help = (key, params) => h('p', { class: 'dm-help dm-small', text: t('planai.' + key, params) });

      /** A page read here: its own text when it has one, otherwise its picture. */
      async function load(p) {
        if (p.ready || p.error) return; try {
          let own = /** @type {string[]} */ ([]);
          if (p.place.kind !== 'image') { const got = await reading.textOf(p.place.dataset, p.place.kind === 'pdf' ? p.place.file || '' : ''); own = (p.place.kind === 'pdf' ? got.get(p.place.page || 0) || [] : Array.from(got.values()).flat()).flatMap((x) => String(x.text).split(/\n+/)); }
          let lines = asking.written(own);
          if (!lines.length && p.place.kind !== 'text') { const { canvas, small } = await scan.sheet(p.place); if (gone) return; if (small) p.small = Math.max(canvas.width, canvas.height); const got = await o.read(await pictureOf(canvas)); if (gone) return; p.sheet = canvas; lines = asking.linesOf(got.words); }
          p.lines = await asking.suggest(lines, vocab, shareScan.personalTexts); p.ready = true;
        } catch (err) { p.error = String((err && err.message) || err); D.log('plan-ai-read', err); }
        if (!gone && page() === p) draw();
      }
      function show(n) { s.n = n; s.box = null; s.from = null; draw(); load(page()); }
      const canvas = /** @type {HTMLCanvasElement} */ (h('canvas', { class: 'dm-plan-page', role: 'img', 'aria-label': t('planai.copy'), 'data-planai-copy': '' })); let copy = /** @type {any} */ (null);
      function paint() {
        const p = page(); if (!drawable(p)) return; copy = asking.copyOf(p.sheet, p.lines, p.drawn, p.whole); frame();
      }
      function frame() {
        const from = copy.canvas; const k = Math.min(1, 1600 / Math.max(from.width, from.height)); const [w, v] = [Math.round(from.width * k), Math.round(from.height * k)]; canvas.width = w; canvas.height = v; const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, w, v);
        // While something is to be shown, what is held back stands faintly under the copy: on this screen only.
        if (s.show) { g.globalAlpha = 0.35; g.globalCompositeOperation = 'multiply'; g.drawImage(page().sheet, 0, 0, w, v); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
        if (s.box) { const tk = D.require('viz/theme').tokens(); g.lineWidth = 3; g.strokeStyle = tk.accent; g.strokeRect(s.box[0] * w, s.box[1] * v, (s.box[2] - s.box[0]) * w, (s.box[3] - s.box[1]) * v); }
      }
      const at = (e) => { const r = canvas.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; }; const boxed = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
      canvas.addEventListener('pointerdown', (e) => { if (e.button || !copy) return; e.preventDefault(); s.from = at(e); try { canvas.setPointerCapture(e.pointerId); } catch (_err) { /* a pointer made by a test */ } });
      canvas.addEventListener('pointermove', (e) => { if (!s.from) return; s.box = boxed(s.from, at(e)); frame(); });
      canvas.addEventListener('pointerup', (e) => { if (!s.from) return; const b = boxed(s.from, at(e)); s.from = null; s.box = null; if (b[2] - b[0] > 0.003 && b[3] - b[1] > 0.003) { page().drawn.push({ show: s.show, box: b }); draw(); } else frame(); });
      canvas.addEventListener('pointercancel', () => { s.from = null; s.box = null; if (copy) frame(); });

      const WHY = ['signed', 'beside', 'names', 'personal', 'unsure'];
      function lineRow(l, i) {
        const shown = l.words.map((w) => (l.on && !l.all && !w.sure ? '[…]' : w.text)).join(' ');
        // A line that was held back goes whole when the person says so; one suggested keeps its gaps.
        const tick = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', checked: l.on ? true : null, 'data-planai-line': String(i), onchange: () => { l.on = tick.checked; l.all = l.on && !!l.why; draw(); } }));
        return h('label', { class: 'dm-check' }, tick, h('span', {}, h('span', { text: shown }), l.why && !l.on ? h('span', { class: 'dm-list-sub', text: ' ' + t('planai.why.' + (WHY.includes(l.why) ? l.why : 'unsure')) }) : null));
      }
      function draw() {
        if (gone) return; const p = page(); copy = null; const parts = [h('p', { class: 'dm-small', text: t('planai.intro') })];
        if (s.provider) {
          const which = /** @type {any} */ (h('dm-select', { label: t('ai.provider'), 'data-planai-provider': '' })); which.options = s.all.map((x) => ({ value: x.id, label: x.name })); which.value = s.provider.id; which.addEventListener('change', () => { s.provider = s.all.find((x) => x.id === which.value) || s.provider; again(); keys.refresh().then(() => draw()); });
          parts.push(h('div', { class: 'dm-row-wrap' }, which, aiProviders.modelSelect(s.provider, fail), button('providers', 'settings', manage)), aiProviders.keyNotice(s.provider, keys.state, () => keys.refresh().then(() => draw())));
        } else parts.push(h('div', { class: 'dm-row-wrap' }, h('p', { class: 'dm-help dm-small', 'data-planai-none': '', text: t('ai.providers.none') }), button('providers', 'settings', manage)));
        const nav = h('div', { class: 'dm-row-wrap' }, h('strong', { 'data-planai-page': String(s.n + 1), text: t('planai.page', { n: s.n + 1, all: pages.length }) }), button('prev', 'chevron-left', () => show(s.n - 1), { disabled: s.n ? null : true, variant: 'ghost', 'icon-only': true }), button('next', 'chevron-right', () => show(s.n + 1), { disabled: s.n < pages.length - 1 ? null : true, variant: 'ghost', 'icon-only': true }));
        const sw = (id, on, fn) => { const x = /** @type {any} */ (h('dm-switch', { label: t('planai.' + id), ['data-planai-' + id]: '' })); x.checked = on; x.addEventListener('change', () => { fn(x.checked); draw(); }); return x; };
        parts.push(nav); if (o.places.length > pages.length) parts.push(help('most', { n: pages.length }));
        if (p.error) parts.push(h('p', { class: 'dm-error dm-small', 'data-planai-error': '', text: p.error }), D.require('ui/consent-way').button(p.error, () => { p.error = ''; draw(); return load(p); })); else if (!p.ready) parts.push(h('dm-progress', { indeterminate: true, said: true, label: t('planai.reading') }));
        else {
          if (p.small) parts.push(h('p', { class: 'dm-warn dm-small', 'data-planai-small': String(p.small), text: t('planscan.small.read', { n: i18n.formatNumber(p.small) }) }));
          p.seen = true; parts.push(sw('send', !p.out, (on) => { p.out = !on; }));
          if (!p.out) {
            const asPicture = pictured(p); if (drawable(p)) { parts.push(sw('cut', !p.whole, (on) => { p.whole = !on; }), providers.seesImages(s.provider) ? sw('astext', s.text, (on) => { s.text = on; again(); }) : help('noimages')); if (p.whole && asPicture) parts.push(h('p', { class: 'dm-warn dm-small', 'data-planai-whole': '', text: t('planai.whole') })); }
            const lines = h('div', { class: 'dm-stack-xs', role: 'group', 'aria-label': t('planai.lines'), 'data-planai-lines': '' }, p.lines.map(lineRow));
            if (asPicture) {
              const tool = (id, icon, on) => button(id, icon, () => { s.show = on; draw(); }, { 'aria-pressed': String(s.show === on), variant: s.show === on ? 'primary' : undefined });
              parts.push(help('picture'), h('div', { class: 'dm-row-wrap' }, tool('hide', 'scissors', false), tool('reveal', 'eye', true), button('undo', 'undo-2', () => { p.drawn.pop(); draw(); }, { disabled: p.drawn.length ? null : true })), s.show ? help('faint') : null, h('div', { class: 'dm-plan-page-host' }, canvas)); paint();
              if (!p.whole && p.lines.length) parts.push(h('h3', { text: t('planai.lines') }), lines);
            } else { const out = textFor(p); parts.push(help('text'), h('pre', { class: 'dm-small', 'data-planai-text': '', text: out || t('planai.nothing') })); if (!p.whole) parts.push(h('h3', { text: t('planai.lines') }), lines); }
          }
        }
        const going = () => pages.filter((x) => !x.out && sends(x)).length; const left = pages.filter((x) => !x.out && !x.seen).length; parts.push(h('p', { class: 'dm-help dm-small', 'aria-live': 'polite', 'data-planai-left': String(left), text: left ? t('planai.unseen', { n: left }) : s.provider ? (going() ? t('planai.goes', { n: going(), host: hostOf(s.provider) }) : t('planai.nopages')) : '' }));
        if (s.note) parts.push(h('p', { class: 'dm-error dm-small', 'data-planai-note': '', text: s.note }));
        const focus = /** @type {any} */ (document.activeElement); const attr = focus && el.contains(focus) ? (focus.closest('dm-button, dm-switch, dm-select, input') || focus).getAttributeNames().find((x) => /^data-planai-/.test(x)) : ''; const value = attr ? (focus.closest(`[${attr}]`) || focus).getAttribute(attr) : '';
        replace(el, ...parts.filter(Boolean)); if (attr) { const next = /** @type {any} */ (el.querySelector(value ? `[${attr}="${value}"]` : `[${attr}]`)); const to = next && (next.matches('input') ? next : next.querySelector('button, select, input')); if (to && !to.disabled) to.focus({ preventScroll: true }); }
      }
      /** Whether a page has anything that goes: a blank one, or one with everything cut off, sends nothing (G687). @param {any} p */
      const sends = (p) => (pictured(p) ? p.whole || p.drawn.some((/** @type {any} */ d) => d.show) || p.lines.some((/** @type {any} */ l) => asking.going(l).some((/** @type {any} */ x) => x.box)) : !!textFor(p));
      /** A page as text: the lines chosen, or with the cutting off all that was read. */
      const textFor = (p) => asking.textOf(p.whole ? p.lines.map((l) => Object.assign({}, l, { on: true, all: true })) : p.lines);
      async function manage() { try { await aiProviders.manage(ctx); } catch (err) { fail(err); } }
      /** A provider or its model is another now. */
      async function changed() { const saw = providers.seesImages(s.provider); s.all = await providers.list(); s.provider = (s.provider && s.all.find((p) => p.id === s.provider.id)) || s.all[0] || null; if (saw !== providers.seesImages(s.provider)) again(); await keys.refresh(); draw(); }
      /** Whether it may go now, and if not why. */
      function check() {
        const going = pages.filter((p) => !p.out); s.note = !s.provider ? t('ai.providers.none') : keys.state === 'missing' ? t('ai.key.missing', { name: s.provider.name }) : keys.state === 'locked' ? t('ai.key.locked', { name: s.provider.name }) : going.some((p) => !p.seen) ? t('planai.unseen', { n: going.filter((p) => !p.seen).length }) : !going.some(sends) ? t('planai.nopages') : '';
        if (s.note) draw(); return !s.note;
      }

      const unsubscribe = providers.subscribe(() => { if (!gone) changed().catch(fail); }); await keys.refresh(); draw(); load(page());
      try {
        const ok = await ui.dialog.open({ title: t('planai.title'), size: 'lg', body: el, actions: [{ label: t('common.cancel'), value: false }, { label: t('planai.go'), value: true, variant: 'primary', primary: true, check }] }); if (ok !== true) return null;
        await idb.setSetting(LAST, s.provider.id); const provider = (await providers.get(s.provider.id)) || s.provider; const out = [];
        for (const p of pages) {
          if (p.out) continue; const picture = pictured(p); const pictures = picture ? asking.picturesOf(asking.copyOf(p.sheet, p.lines, p.drawn, p.whole)) : []; const text = picture ? '' : textFor(p); if (!pictures.length && !text) continue;
          out.push({ place: p.place, lines: p.lines, width: p.sheet ? p.sheet.width : 1, height: p.sheet ? p.sheet.height : 1, text, pictures, open: p.whole || p.drawn.some((d) => d.show) }); await new Promise((r) => setTimeout(r, 0));
        }
        if (!out.length) { ui.toast.show(t('planai.nopages'), { kind: 'warn' }); return null; } return { provider, pages: out };
      } finally { gone = true; unsubscribe(); keys.destroy(); for (const p of pages) if (p.sheet) p.sheet.width = 0; if (D.has && D.has('engines/ocr')) D.require('engines/ocr').terminate(); }
    }
    return { open };
  });
})();
