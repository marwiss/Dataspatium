// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Placera mot en länkad modell (P-16), a panel of the model view's inspector: the person chooses which of the two models moves, points
 * out a point that is the same in both, and gives the direction by a second such point or as an angle (data/model-align). The points
 * are clicked in the 3D view, drawn to corners and edges, or written as x, y and z in each model's own metres. The result is the
 * moved model's map conversion, one step set_site in its own file's Ändringar; its geometry and its IfcSite stay as they are.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/place-link', ['ui/base', 'ui/basic', 'data/model-align', 'data/geo'], (base, basic, align, geo) => {
    const { h, t, i18n, replace } = base;
    const fmt = (v, digits = 3) => i18n.formatNumber(Number(v), { maximumFractionDigits: digits });
    /** The second points lie this many metres farther apart in one model than in the other: worth a warning. */
    const DIFFERS = 0.05;
    const number = (x) => (/^[-+]?\d*[.,]?\d+$/.test(x) ? Number(x.replace(',', '.')) : NaN);
    /** Three numbers written with spaces or semicolons between them; null for anything else. @param {string} text */
    function pointOf(text) {
      const v = String(text || '').trim().replace(/−/g, '-').split(/[;\s]+/).map(number);
      return (v.length === 2 || v.length === 3) && v.every(Number.isFinite) ? [v[0], v[1], v[2] || 0] : null;
    }
    /** A point as it is typed, with the language's decimal comma (G346). @param {number[]} p */
    const textOf = (p) => p.map((v) => { const x = String(Math.round(v * 1e4) / 1e4); return /,/.test(i18n.formatNumber(1.5)) ? x.replace('.', ',') : x; }).join('  ');
    /** The points in the order they are asked for: the moved model's and the still one's first, then their second ones. */
    const KEYS = ['own', 'other', 'own2', 'other2'];

    /**
     * @param {{datasetId?: string, slot: number, files: () => any[], places: () => Promise<any[]>, heights?: () => Promise<number[]>, view: () => any, add: (slot: number, args: any) => Promise<any>, onDone: () => void, place: () => void}} options
     *   datasetId: the model in the view, whose panel keeps what is typed; slot: the linked model chosen; files: the federation's files with how each is placed (data/model-links placedFiles); places: their
     *   placements on the map, in the files' order; heights: their sites' own heights; view: the 3D view's handle, null while another view shows; add: the step into a file's
     *   change set; onDone: the panel closes; place: Placera på kartan for the model in the view
     */
    function create(options) {
      let release = () => {};
      const s = { loading: true, slot: options.slot, moves: 0, by: 'points', points: /** @type {Record<string, string>} */ ({ own: '', other: '', own2: '', other2: '' }), turn: '', height: true, picking: '', said: '', error: '', adding: false, gone: false };
      const el = h('div', { class: 'dm-stack-sm', 'data-place-link': '' });
      /** @type {Map<number, any>} */ const placeOf = new Map();
      /** The height each file's IfcSite is placed at, in metres. @type {Map<number, number>} */ const siteHeights = new Map();
      let tool = null; let before = null; let toolIn = null;
      const fileOf = (slot) => options.files().find((f) => f.slot === slot) || { slot, name: '', placed: { matrix: null } };
      const still = () => (s.moves ? 0 : s.slot);
      const slotOf = (key) => (key.startsWith('own') ? s.moves : still());
      const keys = () => (s.by === 'points' ? KEYS : KEYS.slice(0, 2));
      const refused = () => align.refusal(placeOf.get(still()));

      async function load() {
        try {
          const places = await options.places();
          const heights = options.heights ? await options.heights() : [];
          options.files().forEach((f, i) => { placeOf.set(f.slot, places[i] || null); siteHeights.set(f.slot, Number(heights[i]) || 0); });
          // The one without a place moves to the one with it; with both placed, the model in the view, as a building onto its ground.
          s.moves = align.refusal(placeOf.get(s.slot)) && !align.refusal(placeOf.get(0)) ? s.slot : 0;
        } catch (err) { s.error = String((err && err.message) || err); }
        s.loading = false;
        if (options.datasetId && !s.gone) keep(options.datasetId);
        render();
      }
      /** What is typed and pointed out waits for the panel's next opening for the same linked model (ui/bearbeta/unsaved). @param {string} datasetId */
      function keep(datasetId) {
        const placed = () => JSON.stringify([placeOf.get(0) || null, placeOf.get(s.slot) || null]);
        release = D.require('ui/bearbeta/unsaved').attach({ datasetId, key: 'place-link', name: t('placelink.title'), el,
          read: () => (Object.values(s.points).some((x) => x.trim()) || s.turn.trim() ? { slot: s.slot, id: fileOf(s.slot).id, moves: s.moves, by: s.by, points: Object.assign({}, s.points), turn: s.turn, height: s.height, placed: placed() } : null),
          write: (d) => {
            if (d.slot !== s.slot || d.id !== fileOf(s.slot).id) return null;
            const { moves, by, points, turn, height } = d; Object.assign(s, { moves, by, points: Object.assign({}, points), turn, height });
            if (d.placed !== placed()) s.said = t('placelink.changed');
            return true;
          } });
      }

      // ---- the points in the 3D view ----
      const local = (slot, p) => (slot ? align.toLink(fileOf(slot).placed.matrix, p) : p.slice(0, 3));
      const inView = (slot, p) => (slot ? align.fromLink(fileOf(slot).placed.matrix, p) : p);
      function marks() {
        const view = options.view();
        if (!view) return;
        const at = {};
        for (const key of keys()) { const p = pointOf(s.points[key]); if (p) at[key] = inView(slotOf(key), p); }
        const line = (a, b) => (at[a] && at[b] ? [[at[a], at[b]]] : []);
        view.setSketch({ handles: Object.values(at), lines: line('own', 'own2').concat(line('other', 'other2')), labels: Object.keys(at).map((key) => ({ at: at[key], text: t('placelink.mark.' + key) })) });
      }
      function pick(key) {
        const view = options.view();
        if (!view) { s.said = t('placelink.3d'); render(); return; }
        s.picking = key; s.said = '';
        if (!tool || toolIn !== view) {
          before = view.tool ? view.tool() : null; toolIn = view;
          tool = {
            click: (x, y) => {
              if (!s.picking) return;
              const hit = view.snapIn3d(x, y);
              const slot = slotOf(s.picking);
              if (!hit || D.require('data/federation').split(hit.id).slot !== slot) { s.said = t('placelink.other', { name: fileOf(slot).name }); render(); return; }
              s.points[s.picking] = textOf(local(slot, hit.at));
              const next = keys().find((k) => !pointOf(s.points[k]));
              if (next) { s.picking = next; s.said = ''; } else stop();
              render();
            },
            key: (ev) => { if (ev.key === 'Escape') { if (ev.preventDefault) ev.preventDefault(); stop(); render(); } },
          };
        }
        view.setTool(tool);
        render();
      }
      function stop() {
        s.picking = ''; s.said = '';
        if (tool && toolIn && (!toolIn.tool || toolIn.tool() === tool)) toolIn.setTool(before);
        tool = null; before = null; toolIn = null;
      }

      /** What the points and the direction give, or why nothing yet: {place, turn, apart} | {error} | null. */
      function result() {
        const p = Object.fromEntries(keys().map((k) => [k, pointOf(s.points[k])]));
        if (keys().some((k) => !p[k])) return null;
        const turn = s.by === 'angle' ? number(s.turn.trim().replace(/−/g, '-')) : 0;
        if (s.by === 'angle' && !Number.isFinite(turn)) return null;
        return align.align(placeOf.get(still()), { own: p.own, other: p.other, own2: p.own2, other2: p.other2, turn, height: s.height, was: placeOf.get(s.moves), siteHeight: siteHeights.get(s.moves) || 0 });
      }
      async function apply() {
        const got = /** @type {any} */ (result());
        if (s.adding || !got || got.error) return false;
        const args = align.stepOf(got.place, got.at);
        if (!args) { s.error = t('place.err.crs', { crs: got.place.crs }); render(); return false; }
        s.adding = true; s.error = ''; render();
        const out = (await options.add(s.moves, args)) || {};
        s.adding = false;
        if (out.error) { s.error = String(out.error); render(); return false; }
        options.onDone();
        return true;
      }

      function field(key) {
        const name = fileOf(slotOf(key)).name;
        const i = /** @type {any} */ (h('dm-input', { label: t('placelink.point.' + key, { name }), value: s.points[key], placeholder: 'x  y  z', title: t('placelink.point.tip', { name }), 'data-place-link-point': key }));
        i.addEventListener('change', () => { s.points[key] = String(i.value || ''); render(); });
        return h('div', { class: 'dm-row' }, h('div', { class: 'dm-grow' }, i),
          basic.button({ label: t('placelink.pick'), icon: 'mouse-pointer-2', 'icon-only': true, size: 'sm', pressed: String(s.picking === key), title: t('placelink.pick.tip', { name }), 'data-place-link-pick': key, onClick: () => { if (s.picking === key) { stop(); render(); } else pick(key); } }));
      }
      function outcome() {
        const got = /** @type {any} */ (result());
        if (!got) return null;
        if (got.error) return h('p', { class: 'dm-warn dm-small', 'data-place-link-result': got.error, text: t('placelink.err.' + got.error, { name: fileOf(still()).name }) });
        const p = got.place;
        return h('div', { class: 'dm-stack-xs', 'data-place-link-result': 'ok' },
          h('p', { class: 'dm-small', text: t('placelink.result', { name: fileOf(s.moves).name, crs: geo.crsText(p.crs) || p.crs, eastings: fmt(p.eastings), northings: fmt(p.northings), height: fmt(p.height), rotation: fmt(p.rotation, 4) }) }),
          got.apart !== null ? h('p', { class: (Math.abs(got.apart) > DIFFERS ? 'dm-warn' : 'dm-help') + ' dm-xs', 'data-place-link-apart': String(Math.round(got.apart * 1000) / 1000), text: t(Math.abs(got.apart) > DIFFERS ? 'placelink.apart' : 'placelink.apart.ok', { distance: fmt(Math.abs(got.apart)) }) }) : null);
      }
      function render() {
        if (s.gone) return;
        if (s.loading) { replace(el, h('p', { class: 'dm-help dm-small', text: t('element.edit.loading') })); return; }
        const files = options.files(); const own = fileOf(0); const link = fileOf(s.slot); const no = refused();
        const reset = () => { stop(); s.points = { own: '', other: '', own2: '', other2: '' }; s.error = ''; render(); };
        const angle = /** @type {any} */ (h('dm-input', { label: t('placelink.turn'), value: s.turn, inline: '', inputmode: 'decimal', title: t('placelink.turn.tip', { name: fileOf(s.moves).name, still: fileOf(still()).name }), 'data-place-link-turn': '' }));
        angle.addEventListener('change', () => { s.turn = String(angle.value || ''); render(); });
        const height = /** @type {any} */ (h('dm-switch', { label: t('placelink.height'), title: t('placelink.height.tip'), 'data-place-link-height': '' }));
        height.checked = s.height;
        height.addEventListener('change', () => { s.height = !!height.checked; render(); });
        const got = /** @type {any} */ (result());
        replace(el,
          files.length > 2 ? basic.select(t('placelink.link'), files.filter((f) => f.slot).map((f) => ({ value: String(f.slot), label: f.name })), String(s.slot), (v) => { const moved = !!s.moves; s.slot = Number(v); s.moves = moved ? s.slot : 0; reset(); }, { 'data-place-link-link': '' }) : null,
          basic.select(t('placelink.moves'), [own, link].map((f) => ({ value: String(f.slot), label: f.name })), String(s.moves), (v) => { s.moves = Number(v); reset(); }, { title: t('placelink.moves.tip'), 'data-place-link-moves': '' }),
          no ? h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-warn dm-small', 'data-place-link-refused': no, text: t('placelink.err.' + no, { name: fileOf(still()).name }) }),
            no === 'noplace' && !still() ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('place.button'), icon: 'map-pin', size: 'sm', title: t('georef.fix.place.tip'), 'data-place-link-place': '', onClick: options.place })) : null) : null,
          ...(no ? [] : [
            basic.select(t('placelink.by'), ['points', 'angle'].map((v) => ({ value: v, label: t('placelink.by.' + v) })), s.by, (v) => { stop(); s.by = v; render(); }, { 'data-place-link-by': '' }),
            ...keys().map(field), s.by === 'angle' ? angle : null, height,
            h('p', { class: 'dm-help dm-xs', role: 'status', 'data-place-link-said': s.picking, text: s.said || (s.picking ? t('placelink.now.' + s.picking, { name: fileOf(slotOf(s.picking)).name }) : '') }),
            outcome()]),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-place-link-error': '', text: s.error }) : null,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('element.edit.add'), icon: 'plus', size: 'sm', loading: s.adding, disabled: no || !got || got.error ? '' : null, title: t('placelink.add.tip', { name: fileOf(s.moves).name }), 'data-place-link-add': '', onClick: () => { void apply(); } }),
            basic.button({ label: t('common.cancel'), size: 'sm', variant: 'ghost', title: t('place.cancel.tip'), 'data-place-link-cancel': '', onClick: options.onDone })));
        marks();
      }
      render();
      load();
      return { el, state: s, pick, apply, result,
        /** The 3D view drawn anew: the marks are drawn in it, and a point being picked is picked there. */
        attach: () => { if (s.gone || s.loading) return; if (s.picking) { const key = s.picking; tool = null; before = null; toolIn = null; pick(key); } else render(); },
        destroy: () => { stop(); s.gone = true; release(); const view = options.view(); if (view) view.setSketch(null); } };
    }
    return { create, pointOf };
  });
})();
