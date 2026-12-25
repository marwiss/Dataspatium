// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Granska tolkningen* (P-1059), a step of ui/bearbeta/plan-digitise: the plan boundary, the interpreted provisions and the areas gone
 * through one at a time, each with the piece of the document it comes from beside what it became. The reviewer says that it is right or
 * marks it as unsure with the reason, and gives its usability and quality, which go into the plan file (data/plan-review). The page
 * and the box a provision stands in are pointed out in a picture of the document (`choosePlace`); an area's are counted from where the
 * map sheet lies.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-review', ['ui/base', 'ui/basic', 'data/plan-work', 'data/plan-review', 'data/plan-exchange', 'data/plan-scan', 'data/underlays', 'viz/theme', 'data/plan'], (base, basic, work, review, exchange, scan, underlays, theme, plan) => {
    const { h, t, i18n, replace } = base;
    /** The longest side of a piece shown, in pixels, and the room round a box as a part of its size. */
    const PIECE = 900; const ROOM = 0.15;

    /** The sheet read last, kept while the next pieces are cut from it; dropped with the panel. */
    function reader() {
      let key = ''; let held = /** @type {Promise<HTMLCanvasElement>|null} */ (null);
      return {
        /** @param {any} place @returns {Promise<HTMLCanvasElement>} */
        of(place) { const k = scan.keyOf(place); if (k !== key || !held) { key = k; held = scan.sheet(place).then((x) => x.canvas); held.catch(() => { if (key === k) { key = ''; held = null; } }); } return held; },
        drop() { key = ''; held = null; },
      };
    }
    /** A piece of a sheet: the box with some room, its lines or its own outline drawn over it. @param {HTMLCanvasElement} sheet @param {any} place @param {HTMLCanvasElement} out */
    function cut(sheet, place, out) {
      const b = place.box || [0, 0, 1, 1]; const pad = place.box ? Math.max((b[2] - b[0]) * sheet.width, (b[3] - b[1]) * sheet.height) * ROOM : 0;
      const x0 = Math.max(0, b[0] * sheet.width - pad); const y0 = Math.max(0, b[1] * sheet.height - pad); const w = Math.max(1, Math.min(sheet.width, b[2] * sheet.width + pad) - x0); const v = Math.max(1, Math.min(sheet.height, b[3] * sheet.height + pad) - y0);
      const k = Math.min(1.5, PIECE / Math.max(w, v)); out.width = Math.max(1, Math.round(w * k)); out.height = Math.max(1, Math.round(v * k));
      const g = /** @type {CanvasRenderingContext2D} */ (out.getContext('2d')); g.imageSmoothingQuality = 'high'; g.drawImage(sheet, x0, y0, w, v, 0, 0, out.width, out.height);
      const lines = place.lines || (place.box ? [[[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [b[0], b[1]]]] : []); const tk = theme.tokens();
      for (const [color, width] of [[tk.background, 5], [tk.accent, 2]]) { g.strokeStyle = color; g.lineWidth = Number(width); g.beginPath(); for (const l of lines) l.forEach((p, i) => { const x = (p[0] * sheet.width - x0) * k; const y = (p[1] * sheet.height - y0) * k; if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke(); }
    }

    /**
     * The place of a provision in the plan's documents, pointed out by the person: the document, the page and a box drawn on it.
     * @param {any} ctx shell context @param {{self: string, was: any, pages: ReturnType<typeof reader>}} o self: the plan's own dataset
     * @returns {Promise<any|undefined>} the place, null when it is taken away, undefined when nothing was decided
     */
    async function choosePlace(ctx, o) {
      const { ui } = ctx; const list = scan.candidates(ctx.store.get().datasets || []).filter((c) => c.id !== o.self);
      if (!list.length) { ui.toast.show(t('planreview.place.none'), { kind: 'warn', timeout: 9000 }); return undefined; }
      const s = { item: /** @type {any} */ (null), files: /** @type {any[]} */ ([]), box: o.was && o.was.box ? o.was.box.slice() : null, from: /** @type {number[]|null} */ (null), sheet: /** @type {any} */ (null) }; let turn = 0;
      const canvas = /** @type {HTMLCanvasElement} */ (h('canvas', { class: 'dm-plan-page', role: 'img', 'aria-label': t('planreview.place.page'), 'data-planreview-page': '' }));
      const head = h('div', { class: 'dm-row-wrap' }); const said = h('p', { class: 'dm-help dm-small', 'aria-live': 'polite', 'data-planreview-said': '' });
      const paint = () => {
        if (!s.sheet) return; const k = Math.min(1, 1600 / Math.max(s.sheet.width, s.sheet.height)); const [w, v] = [Math.round(s.sheet.width * k), Math.round(s.sheet.height * k)]; if (canvas.width !== w || canvas.height !== v) { canvas.width = w; canvas.height = v; }
        const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); g.drawImage(s.sheet, 0, 0, w, v);
        if (s.box) { const tk = theme.tokens(); const r = /** @type {[number, number, number, number]} */ ([s.box[0] * w, s.box[1] * v, (s.box[2] - s.box[0]) * w, (s.box[3] - s.box[1]) * v]); g.lineWidth = 7; g.strokeStyle = tk.background; g.strokeRect(...r); g.lineWidth = 3; g.strokeStyle = tk.accent; g.strokeRect(...r); }
        said.textContent = t(s.box ? 'planreview.place.boxed' : 'planreview.place.draw'); whole.toggleAttribute('disabled', !s.box);
      };
      const whole = /** @type {any} */ (basic.button({ label: t('planreview.place.whole'), icon: 'square', size: 'sm', title: t('planreview.place.whole'), 'data-planreview-whole': '', onClick: () => { s.box = null; paint(); } }));
      const select = (attr, label, options, value, change) => { const x = /** @type {any} */ (h('dm-select', { label, ['data-planreview-' + attr]: '' })); x.options = options; x.value = value; x.addEventListener('change', () => change(x.value)); return x; };
      async function open(item, keep) {
        const my = ++turn; s.item = item; if (!keep) s.box = null; s.sheet = null; const file = s.files.find((f) => f.name === item.file);
        replace(head, select('dataset', t('planreview.place.document'), list.map((c) => ({ value: c.id, label: c.name })), item.dataset, (id) => { choose(id, null).catch(failed); }),
          s.files.length > 1 ? select('file', t('planscan.file'), s.files.map((f) => ({ value: f.name, label: f.name })), item.file, (v) => { open(Object.assign({}, item, { file: v }, item.page ? { page: 1 } : {}), false).catch(failed); }) : null,
          file && file.pages > 1 ? select('number', t('planscan.page'), Array.from({ length: file.pages }, (_x, i) => ({ value: String(i + 1), label: String(i + 1) })), String(item.page || 1), (v) => { open(Object.assign({}, item, { page: Number(v) }), false).catch(failed); }) : null);
        said.textContent = t('planscan.busy.read'); const got = await o.pages.of(item); if (my !== turn) return; s.sheet = got; paint();
      }
      async function choose(id, kept) {
        const c = list.find((x) => x.id === id) || list[0]; const ds = (ctx.store.get().datasets || []).find((d) => d.id === c.id); s.files = await underlays.filesOf(ds, c.kind); const file = (kept && s.files.find((f) => f.name === kept.file)) || s.files[0];
        await open(Object.assign({ dataset: c.id, kind: c.kind }, file ? { file: file.name } : {}, c.kind === 'pdf' ? { page: (kept && kept.page) || 1 } : {}), !!kept && c.id === kept.dataset);
      }
      const failed = (err) => { said.textContent = String((err && err.message) || err); D.log('plan-review', err); };
      const at = (e) => { const r = canvas.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
      const boxOf = (p) => /** @type {number[]} */ ([Math.min(s.from[0], p[0]), Math.min(s.from[1], p[1]), Math.max(s.from[0], p[0]), Math.max(s.from[1], p[1])]);
      canvas.addEventListener('pointerdown', (e) => { if (!s.sheet || e.button) return; e.preventDefault(); s.from = at(e); try { canvas.setPointerCapture(e.pointerId); } catch (_err) { /* a pointer made by a test */ } });
      canvas.addEventListener('pointermove', (e) => { if (!s.from) return; s.box = boxOf(at(e)); paint(); });
      canvas.addEventListener('pointerup', (e) => { if (!s.from) return; const b = boxOf(at(e)); s.from = null; s.box = b[2] - b[0] > 0.003 && b[3] - b[1] > 0.003 ? b : null; paint(); });
      canvas.addEventListener('pointercancel', () => { s.from = null; });
      choose(o.was ? o.was.dataset : list[0].id, o.was).catch(failed);
      const actions = [{ label: t('common.cancel'), value: 'no' }].concat(o.was ? [{ label: t('planreview.place.clear'), value: 'clear' }] : [], /** @type {any} */ ([{ label: t('common.save'), value: 'yes', variant: 'primary', check: () => !!s.sheet }]));
      const ok = await ui.dialog.open({ title: t('planreview.place'), help: 'planer', size: 'lg', body: h('div', { class: 'dm-stack', 'data-planreview-place-dialog': '' }, head, said, h('div', { class: 'dm-plan-page-host' }, canvas), h('div', { class: 'dm-row-wrap' }, whole)), actions });
      turn++;
      return ok === 'clear' ? null : ok === 'yes' && s.item ? Object.assign({}, s.item, s.box ? { box: s.box } : {}) : undefined;
    }

    /**
     * @param {any} ctx shell context
     * @param {{ds: () => any, rows: () => any[], info: () => any, notes: () => any, became: (p: any) => string, changed: () => void, reload: () => Promise<void>, show: (row: any|null) => void, place: (p: any) => Promise<void>}} o
     *   became: what a provision became, in words; changed: the plan changed; reload: the notes are to be read again; show: an area
     *   marked on the map and in view, null for none; place: the provision's place chosen anew
     */
    function create(ctx, o) {
      const { ui, shell } = ctx; const pages = reader();
      const el = h('div', { class: 'dm-stack-sm', 'data-planreview': '' });
      const s = { plan: '', at: '', all: false, shown: false, saving: false, form: /** @type {any} */ (null) }; let turn = 0; let gone = false;
      const items = () => work.reviews(o.notes(), o.rows());
      const list = (all) => (s.all ? all : all.filter((x) => !x.state));
      const keyOf = (x) => x.type + ' ' + x.id;
      const find = () => { const l = list(items()); return l.find((x) => keyOf(x) === s.at) || l[0] || null; };
      const nameOf = (x) => (x.type === 'provision' ? [x.provision.mark, x.provision.original].filter(Boolean).join(' ') : x.row.objekttyp === 'planomrade' ? t('plan.type.planomrade') : [t('plan.type.' + x.row.objekttyp), [x.row.beteckning, plan.shownTemplate(x.row.formulering)].filter(Boolean).join(' ')].filter(Boolean).join(': '));
      const placeOf = (x) => (x.type === 'provision' ? x.provision.place : review.placeOf(x.row, o.notes()));
      /** The answers in the form: what the item has, until the person writes. @param {any} x */
      function formOf(x) {
        if (s.form && s.form.key === keyOf(x)) return s.form;
        const f = review.factsOf(x, o.info()); const q = f.kvalitetsbeskrivning; const yn = (v) => (v === undefined ? '' : String(v));
        s.form = { key: keyOf(x), line: x.line, turn: x.type === 'provision' ? x.provision.turn : '', anvandbarhet: f.anvandbarhet || '', beskrivningAnvandbarhet: f.beskrivningAnvandbarhet || '', lines: yn(q && q.korrigeradeGranser), basis: yn(q && q.kontrolleratPlaneringsunderlag), errors: {} };
        return s.form;
      }
      function go(x) { s.at = x ? keyOf(x) : ''; s.form = null; if (s.shown) o.show(x && x.type === 'area' ? x.row : null); draw(); }
      function step(d) { const l = list(items()); if (!l.length) return; const i = l.findIndex((x) => keyOf(x) === s.at); go(l[(Math.max(0, i) + d + l.length) % l.length]); }
      async function finish(state) {
        const x = find(); if (!x || s.saving) return; const f = formOf(x);
        const v = { state, who: o.notes().reviewer, line: f.line, turn: f.turn, anvandbarhet: f.anvandbarhet, beskrivningAnvandbarhet: f.beskrivningAnvandbarhet, lines: f.lines, basis: f.basis };
        f.errors = review.wrong(x, v); const bad = Object.keys(f.errors);
        if (bad.length) { draw(); const first = /** @type {any} */ (el.querySelector(`[data-planreview-field="${bad[0]}"]`)); if (first && first.focus) first.focus(); return; }
        s.saving = true; draw();
        try {
          const before = list(items()); const i = before.findIndex((y) => keyOf(y) === keyOf(x)); const done = await review.finish(s.plan, x, v); if (gone) return;
          await o.reload(); s.saving = false; const after = list(items()); const to = before.slice(i + 1).map(keyOf).find((k) => after.some((y) => keyOf(y) === k)); const next = after.find((y) => keyOf(y) === to) || after.find((y) => keyOf(y) !== keyOf(x)) || after[0] || null;
          go(next); if (done.changed) o.changed();
        } catch (err) { const said = String((err && err.message) || err); ui.toast.show(said, { kind: 'error', timeout: 9000 }); shell.log(said, 'error'); } finally { s.saving = false; if (!gone) draw(); }
      }

      const button = (id, icon, on, more = {}) => basic.button(Object.assign({ label: t('planreview.' + id), icon, size: 'sm', title: t('planreview.' + id), ['data-planreview-' + id]: '', onClick: on }, more));
      const note = (key, params) => h('p', { class: 'dm-help dm-small', 'data-planreview-note': key, text: t('planreview.' + key, params) });
      /** The piece of the document, drawn when it has been read. @param {any} place @param {string} name */
      function piece(place, name) {
        const my = ++turn; const canvas = /** @type {HTMLCanvasElement} */ (h('canvas', { class: 'dm-plan-page', role: 'img', 'aria-label': t('planreview.piece', { name }), 'data-planreview-piece': 'reading' }));
        const host = h('div', { class: 'dm-plan-page-host' }, canvas);
        pages.of(place).then((sheet) => { if (gone || my !== turn) return; cut(sheet, place, canvas); canvas.setAttribute('data-planreview-piece', 'done'); }).catch((err) => { if (!gone && my === turn) replace(host, h('p', { class: 'dm-warn dm-small', 'data-planreview-nopiece': '', text: t('planreview.piece.err', { error: String((err && err.message) || err) }) })); });
        return host;
      }
      function draw() {
        if (gone || !s.shown) return;
        const all = items(); const left = all.filter((x) => !x.state).length; const unsure = all.filter((x) => x.state === 'unsure').length; const x = find(); const parts = [note('note')];
        if (!all.length) { turn++; replace(el, ...parts, note('nothing')); return; }
        const who = /** @type {any} */ (h('dm-input', { label: t('planreview.who'), help: t('planreview.who.help'), 'data-planreview-who': '' })); who.value = o.notes().reviewer; who.addEventListener('change', () => { work.write(s.plan, { reviewer: who.value }).then(() => o.reload()).catch((err) => D.require('ui/overlays').failed(null, err)); });
        const every = /** @type {any} */ (h('dm-switch', { label: t('planreview.all'), 'data-planreview-all': '' })); every.checked = s.all; every.addEventListener('change', () => { s.all = every.checked; s.form = null; draw(); });
        parts.push(h('p', { class: 'dm-small', 'data-planreview-count': '', text: t('planreview.count', { left, ok: all.length - left - unsure, unsure }) }), who, every);
        if (!x) { turn++; replace(el, ...parts, note('done')); return; }
        const l = list(all); const f = formOf(x); const name = nameOf(x); const place = placeOf(x); const area = x.type === 'area'; const outside = !area && x.provision.choice === 'out';
        const field = (key, label, options) => {
          const c = /** @type {any} */ (options ? h('dm-select', { label, 'data-planreview-field': key }) : h('dm-input', { type: 'textarea', rows: '2', label, 'data-planreview-field': key })); if (options) c.options = options; c.value = f[key]; if (f.errors[key]) c.error = t('planreview.err.' + f.errors[key]);
          c.addEventListener(options ? 'change' : 'input', () => { f[key] = c.value; if (f.errors[key]) { delete f.errors[key]; c.error = ''; } }); return c;
        };
        const none = { value: '', label: t('planreview.none') }; const words = (keys, prefix) => [none].concat(keys.map((k) => ({ value: k, label: t(prefix + k) }))); const yesNo = [none, { value: 'true', label: t('common.yes') }, { value: 'false', label: t('common.no') }];
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = [area ? null : { label: t('planreview.became'), value: outside ? t('plandig.choice.out') : o.became(x.provision) }, !area && x.provision.reason ? { label: t('planreview.reason'), value: x.provision.reason } : null,
          { label: t('planreview.by'), value: t('planreview.by.' + x.by) }, x.state ? { label: t('planreview.state'), value: [t('planreview.state.' + x.state), x.who, x.day].filter(Boolean).join(', ') } : null].filter(Boolean);
        const facts = outside ? [] : [field('anvandbarhet', t('plan.field.anvandbarhet'), [none].concat(exchange.RELIABILITY.map((v) => ({ value: v, label: v.charAt(0).toUpperCase() + v.slice(1) }))))];
        const quality = outside ? [] : [field('lines', t('plan.facts.quality.lines'), yesNo), field('basis', t('plan.facts.quality.basis'), yesNo)];
        const boverket = area && x.row.objekttyp === 'planomrade' && !f.beskrivningAnvandbarhet.includes(exchange.DIGITISED) ? h('div', { class: 'dm-row-wrap' }, button('boverket', 'file-text', () => { f.beskrivningAnvandbarhet = [f.beskrivningAnvandbarhet.trim(), exchange.DIGITISED].filter(Boolean).join(' '); draw(); }, { title: t('planreview.boverket.tip') })) : null;
        parts.push(h('div', { class: 'dm-stack-sm', 'data-planreview-one': x.id, 'data-planreview-type': x.type },
          h('div', { class: 'dm-row-wrap' }, h('strong', { text: t('planreview.one', { n: l.findIndex((y) => keyOf(y) === keyOf(x)) + 1, all: l.length }) }), button('prev', 'chevron-left', () => step(-1), { variant: 'ghost', 'icon-only': true }), button('next', 'chevron-right', () => step(1), { variant: 'ghost', 'icon-only': true }), x.state === 'unsure' ? h('dm-badge', { kind: 'warn', text: t('planreview.state.unsure') }) : null),
          h('p', { class: 'dm-small', 'data-planreview-name': '', text: name }), place ? piece(place, name) : note(area ? 'noplace.area' : 'noplace'),
          h('div', { class: 'dm-row-wrap' }, area ? button('show', 'map', () => o.show(x.row, true)) : button('point', 'map-pin', () => { o.place(x.provision).catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })); })), kv,
          area ? field('line', t('planreview.line'), words(work.LINES, 'planreview.line.')) : outside ? null : field('turn', t('planreview.turn'), words(work.TURNS, 'planreview.turn.')),
          ...facts, field('beskrivningAnvandbarhet', t('plan.prop.beskrivningAnvandbarhet')), boverket, ...quality,
          h('div', { class: 'dm-row-wrap' }, button('ok', 'check', () => { finish('ok'); }, { variant: 'primary', loading: s.saving }), button('unsure', 'circle-alert', () => { finish('unsure'); }, { disabled: s.saving ? true : null }))));
        const focus = /** @type {any} */ (document.activeElement); const held = focus && el.contains(focus) ? focus.closest('dm-button, dm-select, dm-switch, dm-input') : null; const attr = held ? held.getAttributeNames().find((a) => /^data-planreview-/.test(a)) : ''; const value = attr ? held.getAttribute(attr) : '';
        replace(el, ...parts);
        // Built anew after each answer, the focus stays on the same control.
        if (attr) { const again = /** @type {any} */ (el.querySelector(value ? `[${attr}="${value}"]` : `[${attr}]`)); const to = again && (again.querySelector('button, select, input, textarea') || again); if (to && !to.disabled) to.focus(); }
      }
      return {
        el, state: s, draw, pages,
        /** How far the review has come. */
        counts() { const all = items(); return { all: all.length, left: all.filter((x) => !x.state).length, unsure: all.filter((x) => x.state === 'unsure').length }; },
        /** The step opened or closed, for the plan shown now. @param {boolean} on */
        show(on) {
          const id = o.ds().id; if (s.plan !== id) { s.plan = id; s.at = ''; s.form = null; pages.drop(); }
          if (on === s.shown) { if (on) draw(); return; }
          s.shown = on; if (on) { const x = find(); if (x && x.type === 'area') o.show(x.row); draw(); } else { turn++; pages.drop(); s.form = null; o.show(null); replace(el); }
        },
        /** The plan's map was drawn anew: the area is marked on it again. */
        mapDrawn() { const x = s.shown ? find() : null; if (x && x.type === 'area') o.show(x.row); },
        destroy() { gone = true; pages.drop(); },
      };
    }
    return { create, choosePlace, reader, cut };
  });
})();
