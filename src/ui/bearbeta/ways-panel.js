// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Gångvägar (P-913, P-914), a panel of the model view's inspector: the longest way to an exit of each room, and the way between two places
 * pointed out, with its narrowest point past the furniture. The way is drawn on the storeys in plan (viz/plan-way), and measured in the
 * file as it is saved, or as the preview has it, with the linked models when that is chosen (analysis/ways, P-976). It is a measure; only a limit the person writes is held against it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ways-panel', ['ui/base', 'ui/basic', 'viz/plan-way'], (base, basic, planWay) => {
    const { h, t, i18n, replace } = base;
    const metres = (v, d = 1) => i18n.formatNumber(v, { minimumFractionDigits: d, maximumFractionDigits: d }) + ' m';
    /** A length written by the person, in metres; null when it is none. @param {string} text */
    const lengthOf = (text) => { const v = Number(String(text).trim().replace(',', '.')); return String(text).trim() && Number.isFinite(v) && v > 0 ? v : null; };

    /** Whether something is written that is no length. @param {string} text */
    const wrong = (text) => !!String(text).trim() && lengthOf(text) === null;

    /**
     * @param {{model: () => any, plan: () => any, planHost: () => HTMLElement|null, showFloor: (z: number|null) => Promise<any>, render: () => void, bytes?: () => Uint8Array|null, links?: () => any[], waiting?: () => number}} view
     *   model: the dataset; plan: the storey shown in 2D, if any; showFloor: shows the storey with its floor at that height, or the first for null; render: the inspector drawn again;
     *   bytes: the preview's file, if one is shown; links: the linked models shown, as analysis/ways takes them; waiting: how many steps no preview has yet
     */
    function create(view) {
      const fresh = () => ({ open: false, mode: 'exit', busy: false, error: '', id: '', stamp: '', exit: /** @type {any} */ (null), room: '', limit: '', a: /** @type {any} */ (null), b: /** @type {any} */ (null), width: '', lift: true, way: /** @type {any} */ (null), picking: '', linked: true, bytes: /** @type {any} */ (null) });
      const s = fresh(); const el = h('div', { class: 'dm-stack-sm', 'data-model-ways': '' });
      let asked = 0; /** @type {any} */ let pick = null; /** @type {{view: any, layer: Promise<any>}|null} */ let drawn = null;
      const ways = () => D.require('analysis/ways');
      const idOf = () => { const ds = view.model(); return ds ? ds.id : ''; }; const stampOf = () => { const ds = view.model(); return ds ? `${ds.id}:${ds.updatedAt || ''}${s.linked ? links().map((x) => ':' + x.slot + '=' + x.id).join('') : ''}` : ''; };
      const links = () => (view.links ? view.links() : []); const bytesNow = () => (view.bytes ? view.bytes() : null); const beside = () => ({ bytes: bytesNow(), links: s.linked ? links() : [] });
      const stale = () => s.stamp !== stampOf() || s.bytes !== bytesNow();

      /** Runs a measuring; its answer is dropped when another was asked for since. @param {() => Promise<any>} work @param {(got: any) => void} done */
      async function run(work, done) {
        const mine = ++asked; s.busy = true; s.error = ''; render();
        try { const got = await work(); if (mine !== asked || !s.open) return; s.busy = false; done(got); } catch (err) { if (mine !== asked) return; s.busy = false; s.error = String((err && err.message) || err); D.log('ways', err); }
        render(); draw();
      }
      /** The room whose way shows: the one chosen, else the one farthest away. */
      const roomNow = () => { const list = s.exit ? ways().longest(s.exit.rooms) : []; return list.find((r) => String(r.id) === s.room) || list[0] || null; };
      const measureExit = () => run(() => ways().escape(idOf(), beside()), (got) => { s.exit = got; s.room = ''; const r = roomNow(); if (r) toWay(r.way); });
      /** Shows the storey the way begins on, unless one with a part of it is shown already. @param {any[]} legs */
      function toWay(legs) { const p = view.plan(); if (!legs.length || (p && legs.some((l) => Math.abs(l.floor - p.frame.origin[2]) <= 0.6))) return; view.showFloor(legs[0].floor).catch((err) => D.log('ways', err)); }
      function measureBetween() {
        s.way = null; draw();
        if (!s.a || !s.b || wrong(s.width)) { asked++; s.busy = false; render(); return; }
        run(() => ways().between(idOf(), s.a, s.b, lengthOf(s.width) || ways().WIDTH, Object.assign({ lift: s.lift }, beside())), (got) => { s.way = got; });
      }

      // ---- on the plan ----
      function shown() {
        if (!s.open) return null;
        if (s.mode === 'exit') { const r = roomNow(); return r ? { legs: r.way } : null; }
        const w = s.way && s.way.legs ? s.way : null;
        return { legs: w ? w.legs : [], narrow: w ? w.narrow : null, lift: t('ways.lift'), label: w && w.narrow ? metres(w.narrow.width, 2) : '', places: [['A', s.a], ['B', s.b]].filter((x) => x[1]).map(([text, p]) => Object.assign({ text }, p)) };
      }
      function draw() {
        const p = view.plan(); const box = view.planHost();
        if (!p || !box) { drawn = null; return; }
        const way = shown();
        if (!way && (!drawn || drawn.view !== p)) { box.removeAttribute('data-model-plan-way'); return; }
        if (!drawn || drawn.view !== p) drawn = { view: p, layer: planWay.create(p) };
        drawn.layer.then((layer) => { if (view.plan() !== p) return; const items = planWay.itemsOf(shown(), { toPlan: p.toPlan, floor: p.frame.origin[2] }); layer.set(items); box.setAttribute('data-model-plan-way', items.map((x) => x.kind).join(',')); })
          .catch((err) => D.log('ways', err));
      }
      function letGo() { if (pick) { pick.stop(); pick = null; } s.picking = ''; }
      /** One of the two places pointed out in plan. @param {'a'|'b'} which */
      async function point(which) {
        const again = s.picking === which; letGo();
        if (again) { render(); return; }
        if (!view.plan()) await view.showFloor(null);
        const pointer = await D.ensure(['ai'], () => D.require('ui/bearbeta/point-out'));
        if (!view.plan() || !s.open || pick) return;
        const p = () => view.plan();
        pick = pointer.create({ view: p, frame: () => p().frame, outline: () => [], z: () => 0, done: (place) => {
          pick = null; s.picking = ''; const now = p(); if (now) now.setSketch(null);
          if (!place || !now) { render(); return; }
          const at = D.require('ui/bearbeta/model-tools').fromStorey(now.frame, place.at, 0);
          s[which] = { at: at.slice(0, 2), z: now.frame.origin[2] };
          // The second place follows on the first.
          if (which === 'a' && !s.b) { measureBetween(); point('b').catch((err) => D.log('ways', err)); } else measureBetween();
        } });
        if (pick.start()) s.picking = which; else pick = null;
        render();
      }

      // ---- the panel ----
      const kv = (items) => { const x = /** @type {any} */ (h('dm-kv')); x.items = items.filter(Boolean); return x; };
      const said = (text, attrs = {}) => h('p', Object.assign({ class: 'dm-help dm-small', text }, attrs));
      /** The storeys the way passes, each a button to its plan. @param {any[]} legs */
      function storeysOf(legs) {
        const list = legs.filter((l, i) => legs.findIndex((x) => x.floor === l.floor) === i); if (list.length < 2) return null;
        return h('div', { class: 'dm-row-wrap' }, ...list.map((l) => basic.button({ label: t('ways.storey', { name: l.name }), size: 'sm', title: t('ways.storey.tip'), 'data-ways-storey': l.name, onClick: () => { view.showFloor(l.floor).catch((err) => D.require('ui/overlays').failed(null, err)); } })));
      }
      function number(key, value, set, attr) {
        // What is no length is kept as written, with the word of it under the field, and nothing is measured with it (G419).
        const x = /** @type {any} */ (h('dm-input', { label: t(key), value, inline: '', inputmode: 'decimal', title: t(key + '.tip'), [attr]: '' }));
        x.addEventListener('change', () => set(String(x.value).trim()));
        return wrong(value) ? [x, h('p', { class: 'dm-error dm-small', role: 'alert', 'data-ways-wrong': '', text: t('ways.err.number') })] : [x];
      }
      function exitPart() {
        const got = s.exit; if (!got) return [];
        if (!got.rooms.length) return [said(t('banalys.norooms'))];
        const list = ways().longest(got.rooms); const r = roomNow(); const lost = got.rooms.length - list.length;
        if (!r) return [said(t('ways.exit.none'), { 'data-ways-none': '' })];
        const nameOf = (x) => t('ways.room', { name: [x.name, x.longName].filter(Boolean).join(' ') || '#' + x.id, storey: x.storey, length: metres(x.distance) });
        const limit = lengthOf(s.limit); const counted = ways().measured(r); const over = limit !== null && counted > limit;
        return [basic.select(t('ways.room.label'), list.map((x) => ({ value: String(x.id), label: nameOf(x) })), String(r.id), (v) => { s.room = v; const now = roomNow(); if (now) toWay(now.way); render(); draw(); }, { 'data-ways-room': '', title: t('ways.room.tip') }),
          kv([{ label: t('ways.length'), value: metres(r.distance) }, r.level ? { label: t('ways.level'), value: metres(r.level) } : null, { label: t('ways.to'), value: t('banalys.to.' + r.from) }]),
          storeysOf(r.way), ...number('ways.limit', s.limit, (v) => { s.limit = v; render(); }, 'data-ways-limit'),
          limit === null ? wrong(s.limit) ? null : said(t('ways.nojudge'), { 'data-ways-nojudge': '' })
            : h('p', { class: over ? 'dm-error dm-small' : 'dm-small', 'data-ways-verdict': over ? 'over' : 'within', text: t(over ? 'ways.over' : 'ways.within', { counted: metres(counted), limit: metres(limit) }) + (r.level ? ' ' + t('ways.steep') : '') }),
          got.assumed ? said(t('banalys.escape.assumed', { storey: got.assumed })) : null, lost ? said(t('ways.lost', { n: lost })) : null, got.without ? said(t('banalys.noshape', { n: got.without })) : null, said(t('ways.exit.how'))];
      }
      function betweenPart() {
        const w = s.way; const place = (which) => basic.button({ label: t(s[which] ? 'ways.place.again' : 'ways.place', { name: which.toUpperCase() }), icon: 'map-pin', size: 'sm', pressed: String(s.picking === which), title: t('ways.place.tip'), 'data-ways-place': which, onClick: () => { point(which).catch((err) => D.require('ui/overlays').failed(null, err)); } });
        const out = [h('div', { class: 'dm-row-wrap' }, place('a'), place('b')), ...number('ways.width', s.width, (v) => { s.width = v; measureBetween(); }, 'data-ways-width')];
        if (s.picking) out.push(said(t('ways.pointing', { name: s.picking.toUpperCase() }), { role: 'status' }));
        if (!w) return out;
        // Shown where the model has a lift; one whose storeys are not known is told of and never guessed at.
        const lifts = w.lifts || { count: 0, used: [], unknown: [] }; const named = (x) => x.name || t('ways.lift');
        if (lifts.count) out.push(h('label', { class: 'dm-check', 'data-tip': t('ways.lift.tip') }, h('input', { type: 'checkbox', checked: s.lift ? true : null, 'data-ways-lift': '', onchange: (/** @type {any} */ ev) => { s.lift = !!ev.target.checked; measureBetween(); } }), h('span', { text: t('ways.lift.may') })));
        const unsure = lifts.unknown.length ? said(t('ways.lift.unknown', { names: i18n.listOf(lifts.unknown.map(named), 4) }), { 'data-ways-lift-unknown': '' }) : null;
        if (w.why) return out.concat([h('p', { class: 'dm-small', 'data-ways-why': w.why, text: t('ways.why.' + w.why) }), unsure]);
        const n = w.narrow;
        const tight = w.wide ? null : h('p', { class: 'dm-warn dm-small', role: 'status', 'data-ways-tight': '', text: t('ways.tight', { width: metres(lengthOf(s.width) || ways().WIDTH, 2) }) });
        return out.concat([tight, kv([{ label: t('ways.length'), value: metres(w.length) }, w.level ? { label: t('ways.level'), value: metres(w.level) } : null, ...lifts.used.map((x) => ({ label: t('ways.lift'), value: t('ways.lift.ride', { name: named(x), from: x.from, to: x.to }) })), { label: t('ways.narrow'), value: n ? metres(n.width, 2) : t('ways.narrow.none') }]),
          storeysOf(w.legs), lifts.used.length ? said(t('ways.lift.how'), { 'data-ways-lift-how': '' }) : null, unsure, said(t('ways.nojudge'), { 'data-ways-nojudge': '' }), said(t('ways.between.how', { n: w.obstacles, cell: i18n.formatNumber(Math.round(w.cell * 100)) }))]);
      }
      function render() {
        if (!s.open) return;
        const waits = view.waiting ? view.waiting() : 0; const some = links().length;
        replace(el, basic.select(t('ways.mode'), ['exit', 'between'].map((x) => ({ value: x, label: t('ways.mode.' + x) })), s.mode, (v) => { letGo(); s.mode = v; start(); }, { 'data-ways-mode': '' }),
          some ? h('label', { class: 'dm-check', 'data-tip': t('ways.linked.tip') }, h('input', { type: 'checkbox', checked: s.linked ? true : null, 'data-ways-linked': '', onchange: (/** @type {any} */ ev) => { s.linked = !!ev.target.checked; start(); } }), h('span', { text: t('ways.linked', { n: some }) })) : null,
          ...(s.busy ? [h('dm-progress', { indeterminate: true, label: t('ways.busy') })] : s.mode === 'exit' ? exitPart() : betweenPart()), s.error ? h('p', { class: 'dm-error dm-small', 'data-ways-error': '', text: s.error }) : null,
          bytesNow() ? said(t('ways.preview'), { 'data-ways-preview': '' }) : null, waits ? said(t('ways.waiting', { n: waits }), { 'data-ways-waiting': '' }) : null);
      }
      /** The mode chosen: the ways to the exits are measured at once, two places are waited for. */
      function start() {
        if (stale()) { Object.assign(s, { exit: null, way: null, stamp: stampOf(), bytes: bytesNow() }); if (s.id !== idOf()) Object.assign(s, { a: null, b: null, room: '', id: idOf() }); }
        if (s.mode === 'exit' && !s.exit) { measureExit(); return; }
        if (s.mode === 'between' && s.a && s.b && !s.way) { measureBetween(); return; }
        asked++; s.busy = false; render(); draw();
      }
      return { el, state: s,
        toggle() { s.open = !s.open; if (s.open) start(); else { asked++; letGo(); draw(); if (D.has('analysis/ways')) ways().forget(); } view.render(); },
        /** A storey has been drawn: the way is drawn on it, and the pointer taken there; a new version of the file is measured again. */
        attach() { if (!s.open) return; if (stale()) start(); else draw(); if (pick) pick.attach(); },
        reset() { asked++; letGo(); drawn = null; Object.assign(s, fresh()); } };
    }
    return { create, lengthOf };
  });
})();
