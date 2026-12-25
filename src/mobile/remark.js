// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Remarks put straight on the plan on the phone (proposal 401, P-2548), for a form that brings a model's plans (`form.remarks`,
 * data/remark-form). The form's page shows the storey's plan with the remarks made: a press where the fault is begins one. Its page has the
 * plan with the place, what it is about (the element or the room, by GlobalId; another near it can be chosen), the photos and the words.
 * It is a row of the form like any other (mobile/field): a draft from the first press, kept on the phone, without a network. What leaves
 * the phone is a BCF file, after the review of its texts and photos (ui/share/issue-review), whichever way it goes.
 *
 * The plan is moved with one finger once it is larger than its frame, and made larger with two or with the buttons; a press that has not moved is a place.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('mobile/remark', ['ui/base', 'ui/basic', 'data/plan-remarks', 'data/photo-camera', 'data/field-form', 'platform/files', 'ui/share/issue-review', 'mobile/photo'], (base, basic, remarks, camera, fieldForm, files, issueReview, photoMod) => {
    const { h, t, i18n, replace } = base;
    const button = basic.button;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = (tag, attrs = {}) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); return el; };
    /** How far a finger may move and still be a press, and how near it must be to a cut element, in CSS pixels. */
    const STILL = 8; const REACH = 14;
    /** The nearness in metres at most, whatever the scale: a small house drawn small would else have no room without a wall near. */
    const REACH_MOST = 0.3;
    const LARGEST = 12; const STEP = 1.6;
    /** The step of the arrow keys, in metres. */
    const KEY_STEP = 0.25;
    const path = (lines) => { const d = []; for (let i = 0; i + 3 < lines.length; i += 4) d.push(`M${lines[i]} ${-lines[i + 1]}L${lines[i + 2]} ${-lines[i + 3]}`); return d.join(''); };

    /** A storey's lines as drawn, made once: the plan is drawn anew with every page. @type {WeakMap<any, {wall: string, outline: string}>} */
    const drawn = new WeakMap();
    function pathsOf(st) {
      let got = drawn.get(st);
      if (!got) {
        const small = (st.elements || []).filter((x) => !x.l && !x.f).flatMap((x) => remarks.boxLines(x.b));
        got = { wall: (st.elements || []).map((x) => (x.l ? path(x.l) : '')).join(''), outline: path((st.rooms || []).flatMap((r) => r.outline).concat(small)) };
        drawn.set(st, got);
      }
      return got;
    }

    class PlanRemark {
      /** @param {any} field the Field of mobile/field */
      constructor(field) { this.field = field; this.storeyName = ''; /** The part of each storey's plan that is seen. @type {Map<string, {k: number, x: number, y: number}>} */ this.views = new Map(); this.els = /** @type {any} */ (null); }
      active() { const r = this.field.form && this.field.form.remarks; return !!(r && r.plans && Array.isArray(r.plans.storeys) && r.plans.storeys.length); }
      storeys() { return this.field.form.remarks.plans.storeys; }
      storey() { const e = this.field.edit; const name = (e && e.place && e.place.storey) || this.storeyName; return this.storeys().find((s) => s.name === name) || this.storeys()[0]; }
      /** The form's own words where a remark has other than a row. @param {string} key @param {any} [params] */
      say(key, params) { const own = 'remark.' + key; return this.active() && i18n.has(own) ? t(own, params) : t(key, params); }

      /** A press on the plan: a new remark from the form's page, the place moved on a remark's own. */
      async press(x, y, reach) {
        const field = this.field;
        const st = this.storey(); const place = remarks.placeOf(st, x, y, remarks.near(st, x, y, reach)[0]);
        if (!field.edit) await field.begin(null, () => field.newRow());
        // The person kept the draft of another remark instead.
        if (!field.edit) return;
        this.storeyName = st.name; field.edit.place = place; field.edit.near = remarks.near(st, x, y, reach);
        this.mark();
        await field.changed();
      }
      /** Another of the elements near the place. @param {string} guid */
      choose(guid) {
        const e = this.field.edit; const about = e && e.place && this.offered(e).find((x) => x.guid === guid);
        if (!about) return;
        Object.assign(e.place, about); this.mark(); this.field.changed();
      }
      /** What the place may be about, with what it is about now among them. */
      offered(e) {
        const p = e.place; const list = e.near || remarks.near(this.storey(), p.x, p.y, REACH_MOST);
        return !p.guid || list.some((x) => x.guid === p.guid) ? list : [{ guid: p.guid, typ: p.typ, name: p.name }].concat(list);
      }

      // ---- the plan ----
      /** The plan of a storey with the places on it, and its buttons. @param {boolean} row whether it is a remark's own page */
      plan(row) {
        const st = this.storey(); const f = photoMod.frameOf(st); const e = this.field.edit;
        const el = svg('svg', { class: 'dm-m-plan', role: 'application', tabindex: '0', 'aria-label': t(row ? 'remark.plan.aria.move' : 'remark.plan.aria', { name: st.name }), 'data-remark-plan': st.name });
        el.style.aspectRatio = `${f.w} / ${f.h}`;
        for (const r of st.rooms || []) {
          const d = []; for (let i = 0; i + 5 < r.tris.length; i += 6) d.push(`M${r.tris[i]} ${-r.tris[i + 1]}L${r.tris[i + 2]} ${-r.tris[i + 3]}L${r.tris[i + 4]} ${-r.tris[i + 5]}Z`);
          el.append(svg('path', { class: 'dm-m-plan-room', d: d.join('') }));
        }
        const lines = pathsOf(st);
        el.append(svg('path', { class: 'dm-m-plan-outline', d: lines.outline }), svg('path', { class: 'dm-m-plan-wall', d: lines.wall }));
        const names = [];
        for (const r of st.rooms || []) { const at = r.n ? camera.middleOf(r) : null; if (at) { const label = svg('text', { class: 'dm-m-plan-name', x: at[0], y: -at[1] }); label.textContent = r.n; el.append(label); names.push(label); } }
        const chosen = svg('path', { class: 'dm-m-plan-chosen', 'data-remark-chosen': '' }); const pins = svg('g'); el.append(chosen, pins);
        this.els = { row, el, f, names, chosen, pins, storey: st, tools: h('div', { class: 'dm-m-plan-tools' }), about: h('div') };
        this.gestures(el);
        el.addEventListener('keydown', (ev) => {
          const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
          if (!step && ev.key !== 'Enter') return;
          const p = row && e && e.place; if (!!p !== !!step) return;
          ev.preventDefault();
          this.press(p ? p.x + (step ? step[0] * KEY_STEP : 0) : (st.box[0] + st.box[2]) / 2, p ? p.y + (step ? step[1] * KEY_STEP : 0) : (st.box[1] + st.box[3]) / 2, REACH_MOST).then(() => { if (this.els) this.els.el.focus({ preventScroll: true }); }).catch((err) => this.field.app.fail(err));
        });
        const larger = (k, label) => button({ label: t(label), icon: k > 1 ? 'plus' : 'minus', 'icon-only': true, title: t(label), 'data-remark-zoom': k > 1 ? 'in' : 'out', onClick: () => this.zoom(k) });
        replace(this.els.tools, larger(1 / STEP, 'photomodel.zoom.out'), larger(STEP, 'photomodel.zoom.in'));
        this.look(); this.mark();
        return el;
      }
      /** The part of the plan that is seen, and what keeps its size on the screen. */
      look() {
        const { el, f, storey, names } = this.els; const v = this.views.get(storey.name) || { k: 1, x: 0, y: 0 };
        v.k = Math.max(1, Math.min(LARGEST, v.k)); const w = f.w / v.k; const hgt = f.h / v.k;
        v.x = Math.max(0, Math.min(f.w - w, v.x)); v.y = Math.max(0, Math.min(f.h - hgt, v.y));
        this.views.set(storey.name, v);
        el.setAttribute('viewBox', `${f.x + v.x} ${f.y + v.y} ${w} ${hgt}`);
        // The page is scrolled past a plan that is seen whole; one made larger is moved itself.
        el.toggleAttribute('data-whole', v.k === 1);
        for (const n of names) n.setAttribute('font-size', String(Math.max(0.3, f.w / 28) / v.k));
        for (const c of this.els.pins.querySelectorAll('circle')) c.setAttribute('r', String(this.size(c.hasAttribute('data-remark-place') ? 60 : 90)));
      }
      size(part) { const v = this.views.get(this.els.storey.name); return this.els.f.w / part / ((v && v.k) || 1); }
      /** Larger or smaller about a point of the frame (from its corner, metres), its middle when none is given. */
      zoom(k, at) {
        const v = this.views.get(this.els.storey.name); const f = this.els.f; const was = v.k; const p = this.field.edit && this.field.edit.place;
        const c = at || (p && this.els.row ? [p.x - f.x, -p.y - f.y] : [v.x + f.w / was / 2, v.y + f.h / was / 2]);
        v.k = Math.max(1, Math.min(LARGEST, was * k));
        v.x = c[0] - (c[0] - v.x) * (was / v.k); v.y = c[1] - (c[1] - v.y) * (was / v.k);
        this.look();
      }
      /** The places and what is chosen. */
      mark() {
        const { row, chosen, pins, storey, about } = this.els; const e = this.field.edit; const p = row && e ? e.place : null;
        const dot = (at, cls, attrs) => svg('circle', Object.assign({ class: cls, cx: at.x, cy: -at.y }, attrs));
        const others = this.field.rows.filter((r) => r.place && r.place.storey === storey.name && !(e && r.id === e.id));
        pins.replaceChildren(...others.map((r) => dot(r.place, 'dm-m-plan-pin', { 'data-remark-pin': r.id })), ...(p ? [dot(p, 'dm-m-plan-spot', { 'data-remark-place': '' })] : []));
        const it = p && p.guid ? (storey.elements || []).find((x) => x.g === p.guid) : null; const room = p && p.typ === 'IfcSpace' ? (storey.rooms || []).find((r) => r.g === p.guid) : null;
        chosen.setAttribute('d', it ? path(it.l || remarks.boxLines(it.b)) : room ? path(room.outline) : '');
        this.look();
        if (!p) { replace(about); return; }
        const list = this.offered(e);
        const label = (x) => (x.typ === 'IfcBuildingStorey' ? t('remark.about.storey', { name: x.name }) : x.typ === 'IfcSpace' ? t('remark.about.room', { name: x.name || x.guid }) : [x.name, x.typ].filter(Boolean).join(' · '));
        replace(about, list.length ? basic.select(t('remark.about'), list.map((x) => ({ value: x.guid, label: label(x) })), p.guid, (v) => this.choose(v), { 'data-remark-about': p.guid }) : h('p', { class: 'dm-help', text: t('remark.about.none') }),
          p.room && p.typ !== 'IfcSpace' ? h('p', { class: 'dm-help', 'data-remark-room': p.roomGuid, text: t('remark.bcf.room', { name: p.room }) }) : null);
      }
      gestures(el) {
        const down = new Map(); let many = false; let moved = false; let from = /** @type {any} */ (null);
        /** A point of the screen from the frame's corner, in metres. */
        const pointOf = (cx, cy) => { const m = el.getScreenCTM(); const p = new DOMPoint(cx, cy).matrixTransform(m.inverse()); return [p.x - this.els.f.x, p.y - this.els.f.y]; };
        const state = () => { const p = Array.from(down.values()); const c = [p.reduce((n, q) => n + q.x, 0) / p.length, p.reduce((n, q) => n + q.y, 0) / p.length]; return { c, apart: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 }; };
        el.addEventListener('pointerdown', (ev) => {
          if (ev.pointerType === 'mouse' && ev.button) return;
          if (!down.size) { many = false; moved = false; }
          down.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, sx: ev.clientX, sy: ev.clientY });
          if (down.size > 1) many = true;
          from = state();
          try { el.setPointerCapture(ev.pointerId); } catch (_e) { /* a synthetic event */ }
        });
        el.addEventListener('pointermove', (ev) => {
          const p = down.get(ev.pointerId); if (!p) return;
          p.x = ev.clientX; p.y = ev.clientY;
          if (!moved && Math.hypot(p.x - p.sx, p.y - p.sy) > STILL) moved = true;
          if (!moved) return;
          const now = state(); const v = this.views.get(this.els.storey.name);
          const a = pointOf(from.c[0], from.c[1]);
          if (from.apart && now.apart) this.zoom(now.apart / from.apart, a);
          const b = pointOf(now.c[0], now.c[1]); const c = pointOf(from.c[0], from.c[1]);
          v.x -= b[0] - c[0]; v.y -= b[1] - c[1]; this.look();
          from = now;
        });
        const up = (ev) => { if (down.delete(ev.pointerId) && down.size) from = state(); };
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
        // The place is taken on the click, not when the finger is lifted: the page would else be another when the click comes, and what stood there be pressed.
        el.addEventListener('click', (ev) => {
          if (many || moved) return;
          const f = this.els.f; const at = pointOf(ev.clientX, ev.clientY); const m = el.getScreenCTM();
          if (at[0] < 0 || at[1] < 0 || at[0] > f.w || at[1] > f.h) return;
          const cm = (v) => Math.round(v * 100) / 100;
          this.press(cm(f.x + at[0]), cm(-(f.y + at[1])), Math.min(REACH_MOST, REACH / Math.max(1e-6, Math.abs(m.a)))).catch((err) => this.field.app.fail(err));
        });
      }
      storeyPick() {
        const list = this.storeys(); const e = this.field.edit;
        if (list.length < 2) return null;
        return basic.select(t('photo.m.storey'), list.map((s) => ({ value: s.name, label: s.name })), this.storey().name, (v) => {
          this.storeyName = v;
          // A place belongs to its storey: another storey asks for a new one.
          if (e && e.place) { e.place = null; e.near = null; this.field.changed(); }
          this.field.app.render();
        }, { 'data-remark-storey': '' });
      }
      /** On the form's page: the plan to press on. */
      card() {
        if (!this.active()) return null;
        const plan = this.plan(false);
        return h('section', { class: 'dm-m-card', 'data-remark-card': '' }, h('h2', { text: t('remark.where') }), h('p', { class: 'dm-help', text: t('remark.where.help') }), this.storeyPick(), plan, this.els.tools, this.over());
      }
      /** That the storey has more than its plan shows (data/remark-form): what is missing cannot be pressed. */
      over() {
        const o = this.storey().over; const n = i18n.formatNumber;
        return o ? h('p', { class: 'dm-help', 'data-remark-over': '', text: [o.left ? t('remark.over.m.left', { n: n(o.left), total: n(o.total) }) : '', o.boxed ? t('remark.over.m.boxed', { n: n(o.boxed) }) : ''].filter(Boolean).join(' ') }) : null;
      }
      /** On a remark's page: its place and what it is about. */
      section() {
        const plan = this.plan(true); this.els.error = h('p', { class: 'dm-field-error', role: 'alert', hidden: '' });
        return h('section', { class: 'dm-m-card', 'data-remark-row': '' }, this.els.about, this.storeyPick(), plan, this.els.tools, h('p', { class: 'dm-help', text: t('remark.move') }), this.els.error);
      }
      showError(message) { const el = this.els && this.els.error; if (el) { el.textContent = message; el.hidden = !message; } }
      leave() { this.els = null; }

      // ---- out of the phone ----
      /**
       * The remarks as BCF files, a file for as much as may go at once, after the review; none when the person says no.
       * @param {any[]} rows @param {any} form @param {(name: string) => Promise<ArrayBuffer|null>} readPhoto @returns {Promise<any[]>}
       */
      async packages(rows, form, readPhoto) {
        if (!rows.length) return [];
        const texts = {}; rows.forEach((r, i) => { const x = remarks.textsOf(r); texts['title' + i] = x.title; texts['description' + i] = x.description; });
        const ok = await issueReview.issue(null, { texts, photo: rows.some((r) => (r.photos || []).length), file: t('defects.send.filename'), project: form.remarks.name });
        if (!ok) return [];
        const at = new Map(rows.map((r, i) => [r.id, i])); const out = []; const parts = fieldForm.batches(rows); const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
        for (let n = 0; n < parts.length; n++) {
          const items = [];
          for (const row of parts[n]) {
            const photos = [];
            for (const p of ok.photo ? row.photos || [] : []) { const bytes = await readPhoto(p.name); if (bytes) photos.push({ name: p.name, type: p.type || 'image/jpeg', bytes: new Uint8Array(bytes) }); }
            const i = at.get(row.id); items.push(await remarks.itemOf(form.remarks, row, { texts: { title: ok.texts['title' + i], description: ok.texts['description' + i] }, photos }));
          }
          const blob = await remarks.write(form.remarks, items);
          out.push({ id: fieldForm.newId('fb'), name: files.safeName(`${form.title} ${stamp}${parts.length > 1 ? '-' + (n + 1) : ''}`, 'bcfzip'), type: 'application/zip', data: blob, kind: 'file', rows: parts[n].map((r) => ({ id: r.id, updatedAt: r.updatedAt, revision: Number(r.revision) || 0 })) });
        }
        return out;
      }
    }
    return { PlanRemark };
  });
})();
