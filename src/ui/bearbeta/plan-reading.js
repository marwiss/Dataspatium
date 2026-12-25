// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The provisions of an older plan read from its documents (P-1058), in the step *Tolka bestämmelserna* of ui/bearbeta/plan-digitise:
 * a document chosen and read on this computer (data/plan-reading), and what was found gone through one at a time, each with the piece
 * of the document it stands in, the provision of today that is proposed, where the proposal comes from and how sure it is. A reading is
 * taken as proposed, changed first in the provision's own dialog, or left out. The person's own AI service can read the document too (P-1058): what is
 * sent is gone through first in ui/bearbeta/plan-ai-read, and what it answers is gone through here as the rest.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-reading', ['ui/base', 'ui/basic', 'data/plan-reading', 'data/underlays', 'ui/bearbeta/plan-review'], (base, basic, reading, underlays, review) => {
    const { h, t, i18n, replace } = base;
    const label = reading.saidOf;

    /**
     * @param {any} ctx shell context
     * @param {{ds: () => any, notes: () => any, day: () => string, newId: () => string, edit: (p: any) => Promise<any|null>, reload: () => Promise<void>}} o edit: the provision's dialog, null when the person lets it go
     */
    function create(ctx, o) {
      const { ui, shell } = ctx; const el = h('div', { class: 'dm-stack-sm', 'data-planread': '' }); const pages = review.reader();
      const s = { plan: '', shown: false, source: '', pages: '', at: '', way: 0, out: false, busy: /** @type {any} */ (null), done: [0, 0], box: [0, 0], boxesLeft: 0, small: 0, saving: false, ways: /** @type {any} */ (null), waysFor: '', asking: '', opening: false }; let turn = 0; let gone = false; let asked = 0;
      const tell = (err) => { const said = String((err && err.message) || err); ui.toast.show(said, { kind: 'error', timeout: 9000 }); shell.log(said, 'error'); };
      // What the catalogue does not know comes last, apart from the rest (P-1694).
      const all = () => { const l = reading.readings(o.notes()); return l.filter((r) => !r.unknown).concat(l.filter((r) => r.unknown)); }; const list = () => all().filter((r) => r.state === (s.out ? 'out' : '')); const one = () => { const l = list(); return l.find((r) => r.id === s.at) || l[0] || null; };
      /** The sources, a document's files each by itself. */
      function sources() {
        const store = ctx.store.get().datasets || [];
        return reading.sources(store, s.plan).flatMap((c) => { const ds = store.find((d) => d.id === c.id); const files = c.kind === 'pdf' ? (ds.documents || []).filter((d) => /\.pdf$/i.test((d && d.name) || '')).map((d) => ({ file: d.name, pages: Number(d.pages) || 1 })) : [{ file: '', pages: 1 }]; return files.map((f) => ({ key: c.id + '|' + f.file, id: c.id, kind: c.kind, file: f.file, pages: f.pages, name: files.length > 1 ? `${c.name}, ${f.file}` : c.name })); });
      }
      /** What is going on, in words: shown as well as told (P-1722). */
      const saying = () => (s.box[1] ? t('planread.busy.boxes', { n: s.box[0], all: s.box[1] }) : s.asking ? t('planread.ai.' + s.asking) : s.done[1] > 1 ? t('planread.busy.page', { n: Math.min(s.done[0] + 1, s.done[1]), all: s.done[1] }) : t('planread.busy'));
      const goingOn = (text, bar, line) => [h('dm-progress', Object.assign({ indeterminate: true, label: text }, bar)), h('p', Object.assign({ class: 'dm-help dm-small', text }, line))];
      /** A picture's words: the reading's own parts are fetched after consent the first time. */
      async function read(picture, /** @type {any} */ stop = null, how = {}) { const engine = await D.ensure(['ocr'], () => D.require('engines/ocr')); if (stop && stop.stop) throw new DOMException('stopped', 'AbortError'); return engine.read(picture, Object.assign({ language: 'sv', words: true }, how)); }
      async function run(source, wanted) {
        if (s.busy) return; const id = s.plan; const stop = { stop: false, end: new AbortController() }; s.busy = stop; s.done = [0, 0]; s.box = [0, 0]; s.boxesLeft = 0; s.small = 0; draw();
        const step = (n, of) => { if (gone || s.plan !== id) return; s.done = [n, of]; s.box = [0, 0]; draw(); };
        const onBox = (n, of) => { if (gone || s.plan !== id || stop.stop) return; s.box = [n + 1, of]; const bar = el.querySelector('[data-planread-busy]'); const said = el.querySelector('[data-planread-say]'); if (bar && said) { bar.setAttribute('label', saying()); said.textContent = saying(); said.setAttribute('data-planread-say', 'boxes'); } };
        try {
          // A picture collection is read picture by picture.
          const files = source.kind === 'image' ? (await underlays.filesOf((ctx.store.get().datasets || []).find((d) => d.id === source.id), 'image')).map((f) => f.name) : [source.file]; let found = 0; let done = 0; let left = 0; let small = 0;
          for (const [i, file] of files.entries()) { if (stop.stop) break; const got = await reading.take(id, source, { file, pages: wanted, day: o.day(), signal: stop, onBox, read: (picture, how) => read(picture, stop, how), onProgress: (n, of) => { if (files.length > 1) step(i, files.length); else step(n, of); } }); found += got.found; done += got.pages; left += got.boxesLeft; small = Math.max(small, got.small || 0); }
          // Stopped before a page was read through, there is nothing to tell.
          if (gone || (stop.stop && !done)) return; if (s.plan === id) { s.boxesLeft = left; s.small = small; } if (left) shell.log(t('planread.boxes.left', { n: left, most: reading.MOST_BOXES }), 'warn'); const said = t(found ? 'planread.done' : 'planread.nothing', { n: found, pages: done }); shell.log(said, found ? 'ok' : 'warn'); ui.toast.show(said, { kind: found ? 'ok' : 'warn', timeout: 7000 }); s.at = ''; s.out = false;
        } catch (err) { if (!gone) tell(err); } finally { if (s.busy === stop) s.busy = null; if (D.has && D.has('engines/ocr')) D.require('engines/ocr').terminate(); if (!gone && s.plan === id) { await o.reload(); draw(); } }
      }
      /** What is going on is ended. */
      const halt = () => { if (s.busy) { s.busy.stop = true; s.busy.end.abort(); } };
      /** The person's AI service asked about a document, after its pages have been gone through. */
      async function runAi(source, wanted) {
        if (s.busy || s.opening) return; const id = s.plan; s.opening = true; let stop = /** @type {any} */ (null);
        try {
          const own = { dataset: source.id, kind: source.kind }; const places = source.kind === 'image' ? (await underlays.filesOf((ctx.store.get().datasets || []).find((d) => d.id === source.id), 'image')).map((f) => Object.assign({ file: f.name }, own)) : source.kind === 'pdf' ? wanted.map((page) => Object.assign({ file: source.file, page }, own)) : [own];
          const [asked, view] = await D.ensure(['ai'], () => [D.require('data/plan-ai-read'), D.require('ui/bearbeta/plan-ai-read')]); const sent = await view.open(ctx, { places, read }); if (!sent || gone || s.plan !== id) return;
          stop = { stop: false, end: new AbortController() }; s.busy = stop; s.done = [0, 0]; const day = o.day();
          const items = await asked.ask({ provider: sent.provider, pages: sent.pages, day, signal: stop.end.signal, onStep: (step) => { s.asking = step; if (!gone) draw(); } }); if (stop.stop) return;
          const n = await reading.keepAsked(id, items, sent.pages.map((p) => p.place)); const said = t(n ? 'planread.ai.done' : 'planread.ai.nothing', { n }); shell.log(said, n ? 'ok' : 'warn'); if (!gone) { ui.toast.show(said, { kind: n ? 'ok' : 'warn', timeout: 7000 }); s.at = ''; s.out = false; s.waysFor = ''; }
        } catch (err) { if (!gone && !(stop && stop.stop)) tell(err); } finally { s.opening = false; s.asking = ''; if (stop && s.busy === stop) s.busy = null; if (!gone && s.plan === id) { await o.reload(); draw(); } }
      }
      const guard = (fn) => async () => { if (s.saving) return; s.saving = true; draw(); try { await fn(); } catch (err) { tell(err); } finally { s.saving = false; if (!gone) draw(); } };
      const go = (r) => { s.at = r ? r.id : ''; s.way = 0; };
      /** On to the next one when this is answered. */
      async function answer(r, fn) { const l = list(); const i = l.findIndex((x) => x.id === r.id); const next = l[i + 1] || l[i - 1] || null; if (await fn() === false) return; go(next); await o.reload(); }
      const take = (r, way, edit) => guard(() => answer(r, async () => {
        let p = reading.provisionOf(o.newId(), r, way); if (edit) { p = await o.edit(p); if (!p) return false; } await reading.accept(s.plan, r.id, p); return true;
      }));
      const button = (id, icon, on, more = {}) => basic.button(Object.assign({ label: t('planread.' + id), icon, size: 'sm', title: t('planread.' + id), ['data-planread-' + id]: '', onClick: on }, more));
      const note = (key, params) => h('p', { class: 'dm-help dm-small', 'data-planread-note': key, text: t('planread.' + key, params) });
      function piece(r) {
        const place = reading.placeOf(r); if (!place || !r.box) return null; const my = ++turn; const canvas = /** @type {HTMLCanvasElement} */ (h('canvas', { class: 'dm-plan-page', role: 'img', 'aria-label': t('planreview.piece', { name: r.original.slice(0, 80) }), 'data-planread-piece': 'reading' })); const host = h('div', { class: 'dm-plan-page-host' }, canvas);
        pages.of(place).then((sheet) => { if (gone || my !== turn) return; review.cut(sheet, place, canvas); canvas.setAttribute('data-planread-piece', 'done'); }).catch((err) => { if (!gone && my === turn) replace(host, h('p', { class: 'dm-warn dm-small', text: t('planreview.piece.err', { error: String((err && err.message) || err) }) })); });
        return host;
      }
      /** The proposals for the reading shown, worked out once. @param {any} r */
      function waysOf(r) {
        const key = [s.plan, r.id, o.day()].join('|'); if (s.waysFor === key) return s.ways; s.waysFor = key; s.ways = null; const my = ++asked;
        reading.propose([r], o.day()).then((got) => { if (gone || my !== asked) return; s.ways = reading.withAsked(got[0], r.ai); draw(); }).catch((err) => { D.log('plan-reading', err); if (!gone && my === asked) { s.ways = { level: 'unclear', early: false, options: [] }; draw(); } });
        return null;
      }
      const LEVEL = { sure: 'ok', likely: '', unclear: 'warn' };
      function card(r) {
        const l = list(); const i = l.findIndex((x) => x.id === r.id); const step = (d) => { go(l[(i + d + l.length) % l.length]); draw(); }; const ways = waysOf(r); const ds = (ctx.store.get().datasets || []).find((d) => d.id === (r.at || {}).dataset);
        const from = [ds ? ds.name : '', r.at && r.at.file && (!ds || r.at.file !== ds.name) ? r.at.file : '', r.at && r.at.page ? t('planfind.page', { n: r.at.page }) : '', r.where].filter(Boolean).join(', '); const way = ways ? ways.options[s.way] || ways.options[0] || null : null;
        const kv = /** @type {any} */ (h('dm-kv')); kv.items = [r.mark ? { label: t('plandig.p.mark'), value: r.mark } : null, { label: t('planread.from'), value: from || t('planreview.none') }, r.conf === undefined ? null : { label: t('planread.conf'), value: `${i18n.formatNumber(r.conf)} %` }, r.ai ? { label: t('planread.ai.by'), value: [r.ai.by, r.ai.model].filter(Boolean).join(', ') } : null, r.ai && r.ai.why ? { label: t('planread.ai.why'), value: r.ai.why } : null].filter(Boolean);
        const parts = [h('div', { class: 'dm-row-wrap' }, h('strong', { text: t('planfind.one', { n: i + 1, all: l.length }) }), button('prev', 'chevron-left', () => step(-1), { variant: 'ghost', 'icon-only': true }), button('next', 'chevron-right', () => step(1), { variant: 'ghost', 'icon-only': true })), h('blockquote', { class: 'dm-small', 'data-planread-text': '', text: r.original }), piece(r), r.unknown ? h('p', { class: 'dm-warn dm-small', 'data-planread-unknown': '', text: t('planread.unknown') }) : null, r.unsure ? h('p', { class: 'dm-warn dm-small', 'data-planread-unsure': '', text: t('planread.unsure') }) : null, r.ai && !r.ai.found ? h('p', { class: 'dm-warn dm-small', 'data-planread-notfound': '', text: t('planread.ai.notfound') }) : null, kv];
        if (s.out) return parts.concat(h('div', { class: 'dm-row-wrap' }, button('back', 'undo-2', guard(() => answer(r, () => reading.leave(s.plan, r.id, false))), { disabled: s.saving ? true : null })));
        if (!ways) return parts.concat(goingOn(t('planread.looking'), {}, { 'data-planread-looking': '' }));
        if (way) {
          const older = way.old ? h('span', { class: 'dm-list-sub', text: t('plandig.propose.from', { text: label(way.old) }) }) : null;
          parts.push(h('div', { class: 'dm-row-wrap' }, h('strong', { class: 'dm-small', text: t('planread.proposal') }), h('dm-badge', Object.assign({ text: t('planread.level.' + way.level), 'data-planread-level': way.level }, LEVEL[way.level] ? { kind: LEVEL[way.level] } : {})), way.among > 1 ? h('dm-badge', { text: t('plandig.propose.among', { n: way.among }) }) : null, way.asked ? h('dm-badge', { text: t('planreview.by.ai'), 'data-planread-asked': '' }) : null));
          if (r.ai && !r.ai.entry) parts.push(note('ai.none'));
          parts.push(h('div', { class: 'dm-list' }, ...ways.options.map((w) => h('button', { type: 'button', class: 'dm-list-item', 'aria-pressed': String(w === way), 'data-planread-way': w.entry.uuid, onclick: () => { s.way = ways.options.indexOf(w); draw(); } }, h('span', { class: 'dm-list-main' }, h('span', { text: label(w.entry, w.values) }), w === way ? older : null)))));
        } else if (!r.unknown) parts.push(note('none'));
        if (ways.early) parts.push(note('early')); const whole = !r.unknown && reading.whole(way);
        return parts.concat(h('div', { class: 'dm-row-wrap' }, whole ? button('take', 'check', take(r, way, false), { variant: 'primary', loading: s.saving }) : null, button('edit', 'pencil', take(r, way, true), Object.assign({ disabled: s.saving ? true : null }, whole ? {} : { variant: 'primary' })), button('leave', 'eye-off', guard(() => answer(r, () => reading.leave(s.plan, r.id, true))), { disabled: s.saving ? true : null })));
      }
      function draw() {
        if (gone || !s.shown) return; const parts = [note('note')]; const from = sources(); turn++;
        if (!from.length) parts.push(note('nodocs'));
        else {
          const now = from.find((x) => x.key === s.source) || from[0]; const which = /** @type {any} */ (h('dm-select', { label: t('planreview.place.document'), 'data-planread-source': '' })); which.options = from.map((x) => ({ value: x.key, label: x.name })); which.value = now.key; which.addEventListener('change', () => { s.source = which.value; s.pages = ''; draw(); });
          const which2 = now.pages > 1 ? /** @type {any} */ (h('dm-input', { label: t('planread.pages'), placeholder: t('planread.pages.all', { n: now.pages }), 'data-planread-pages': '' })) : null; if (which2) { which2.value = s.pages; which2.addEventListener('input', () => { s.pages = which2.value; which2.error = ''; }); }
          const pagesNow = () => { const wanted = reading.pagesIn(s.pages, now.pages); if (!wanted && which2) { which2.error = t('planread.pages.err', { n: now.pages }); which2.focus(); } return wanted; }; const start = () => { const wanted = pagesNow(); if (wanted) run(now, wanted); };
          parts.push(which, which2, h('div', { class: 'dm-row-wrap' }, s.busy ? button('stop', 'x', halt) : button('read', 'scan-line', start, { 'data-planread-run': '' }), s.busy ? null : button('ai', 'cpu', () => { const wanted = pagesNow(); if (wanted) runAi(now, wanted); })));
          if (!o.day()) parts.push(note('noday'));
          if (s.busy) parts.push(...goingOn(saying(), { 'data-planread-busy': '' }, { 'data-planread-say': s.box[1] ? 'boxes' : s.asking || 'text' }));
        }
        if (s.boxesLeft) parts.push(h('p', { class: 'dm-warn dm-small', 'data-planread-boxesleft': String(s.boxesLeft), text: t('planread.boxes.left', { n: s.boxesLeft, most: reading.MOST_BOXES }) }));
        if (s.small && !s.busy) parts.push(h('p', { class: 'dm-warn dm-small', 'data-planread-small': String(s.small), text: t('planscan.small.read', { n: i18n.formatNumber(s.small) }) }));
        const have = all(); const count = (x) => have.filter((r) => r.state === x).length; const out = count('out'); const strange = have.filter((r) => r.unknown && r.state === '').length;
        if (have.length) {
          parts.push(h('p', { class: 'dm-small', 'data-planread-count': '', text: t('planread.count', { left: count(''), ok: count('ok'), out }) + (strange ? '. ' + t('planread.count.unknown', { n: strange }) : '') }));
          if (out || s.out) { const sw = /** @type {any} */ (h('dm-switch', { label: t('planfind.showout'), 'data-planread-showout': '' })); sw.checked = s.out; sw.addEventListener('change', () => { s.out = sw.checked; go(null); draw(); }); parts.push(sw); }
          const r = one(); parts.push(r ? h('div', { class: 'dm-stack-sm', 'data-planread-one': r.id }, ...card(r).filter(Boolean)) : note(s.out ? 'noneout' : 'all'));
        }
        const focus = /** @type {any} */ (document.activeElement); const held = focus && el.contains(focus) ? focus.closest('dm-button, dm-select, dm-switch, dm-input, .dm-list-item') : null; const attr = held ? held.getAttributeNames().find((x) => /^data-planread-/.test(x)) : ''; const value = attr ? held.getAttribute(attr) : '';
        replace(el, ...parts.filter(Boolean));
        // Built anew after each answer, the focus stays on the same control.
        if (attr) { const again = /** @type {any} */ (el.querySelector(value ? `[${attr}="${value}"]` : `[${attr}]`)); const to = again && (again.querySelector('button, select, input') || again); if (to && !to.disabled) to.focus(); }
      }
      return {
        el, state: s, draw,
        /** The step opened or closed, for the plan shown now. @param {boolean} on */
        show(on) { const id = o.ds().id; if (s.plan !== id) { halt(); Object.assign(s, { plan: id, source: '', pages: '', at: '', way: 0, out: false, busy: null, boxesLeft: 0, small: 0, waysFor: '', ways: null }); pages.drop(); } s.shown = on; if (on) draw(); else { turn++; pages.drop(); } },
        destroy() { gone = true; halt(); pages.drop(); },
      };
    }
    return { create };
  });
})();
