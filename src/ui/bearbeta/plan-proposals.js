// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Hitta ytor i plankartan* (P-1057), a step of ui/bearbeta/plan-digitise: the machine divides the map sheet put in its place into
 * areas by its lines and colours (data/plan-proposals), and the person goes through them. A proposal is drawn dashed over the plan
 * and is no part of it. One is shown at a time with what was measured of it; more are chosen on the map or by their colour. Approved, with
 * the plan boundary or one of the provisions decided in the step before, they become the plan's areas in one step that can be undone;
 * left out, they are put aside and can be taken back. While the proposals show, their lines are something to snap to when an area
 * is drawn by hand.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-proposals', ['ui/base', 'ui/basic', 'data/plan-proposals', 'data/plan-scan', 'data/plan-work', 'viz/theme'], (base, basic, proposals, scan, work, theme) => {
    const { h, t, i18n, replace } = base;
    const BOUNDARY = 'planomrade';

    /**
     * @param {any} ctx shell context
     * @param {{ds: () => any, rows: () => any[], map: () => any, notes: () => any, specOf: (p: any) => Promise<any>, before: () => void, changed: () => void, reload: () => Promise<void>, hinted: () => void}} o
     *   map: the plan's map (viz/ol-plan) or null; notes: the working notes as read; before: lets the other tools go; changed: the
     *   plan changed; reload: the notes are to be read again; hinted: what the line at the view's foot says changed
     */
    function create(ctx, o) {
      const { ui, shell } = ctx;
      const el = h('div', { class: 'dm-stack-sm', 'data-plan-proposals': '' });
      const s = { plan: '', key: '', lines: 'all', least: '', at: '', chosen: new Set(), as: '', join: false, out: false, pointing: false, busy: /** @type {AbortController|null} */ (null), saving: false, reading: false, error: '', shown: false };
      let layer = /** @type {any} */ (null); let armed = /** @type {any} */ (null); let gone = false; let shapes = /** @type {any} */ (null);
      const failed = (err) => { if (err && err.name === 'AbortError') return; s.error = String((err && err.message) || err); D.log('plan-proposals', err); draw(); };
      const sheets = () => o.notes().scans.filter((x) => x.raster);
      const kept = () => { const list = sheets(); return list.find((x) => scan.keyOf(x) === s.key) || list[list.length - 1] || null; };
      const found = () => { const k = kept(); return (k && o.notes().found.find((f) => f.key === scan.keyOf(k))) || null; };
      const ids = () => new Set(o.rows().map((r) => String(r.objektid)));
      /** The proposals in the state shown: those left, or those left out. */
      function list() { const f = found(); if (!f) return []; const have = ids(); return f.areas.filter((a) => proposals.stateOf(a, have) === (s.out ? 'out' : '')); }
      const usable = () => o.notes().provisions.filter((p) => p.choice && p.choice !== 'out' && p.entry);
      const one = () => { const all = list(); return all.find((a) => a.id === s.at) || all[0] || null; };
      const picked = () => { const all = list(); const some = all.filter((a) => s.chosen.has(a.id)); const now = one(); return some.length ? some : now ? [now] : []; };
      const metres = (v) => t('planfind.area', { m2: i18n.formatNumber(v, { maximumFractionDigits: v < 10 ? 1 : 0 }) });

      // ---- the map ------------------------------------------------------------------------------------------------
      function styles(ol) {
        const tk = theme.tokens(); const line = (color, width, dash) => new ol.style.Stroke({ color, width, lineDash: dash }); const fill = (color, a) => new ol.style.Fill({ color: ol.color.asArray(color).slice(0, 3).concat([a]) });
        const under = new ol.style.Style({ stroke: line(tk.background, 5) });
        return { left: [new ol.style.Style({ stroke: line(tk.accent, 1.5, [6, 4]), fill: fill(tk.accent, 0.04) })], now: [under, new ol.style.Style({ stroke: line(tk.accent, 3, [10, 5]), fill: fill(tk.accent, 0.22) })] };
      }
      /** The proposals drawn over the plan, the chosen ones on top. */
      function mark() {
        const hd = o.map(); const ol = /** @type {any} */ (globalThis).ol; if (gone || !ol || !hd || !hd.alive()) return;
        if (!layer || layer.hd !== hd) { const source = new ol.source.Vector(); const l = new ol.layer.Vector({ source, zIndex: hd.nextZ() }); hd.map.addLayer(l); layer = { hd, source, layer: l }; }
        layer.source.clear(); const f = found(); const k = kept(); if (!s.shown || !f || !k) return;
        const print = `${f.key} ${f.day} ${f.lines} ${f.areas.length} ${JSON.stringify(k.pairs)} ${k.transform} ${hd.code}`;
        if (!shapes || shapes.print !== print || shapes.found !== f.areas.map((a) => a.rings.length + ':' + a.area).join()) {
          let to; try { to = proposals.placer(k, f); } catch (_err) { return; }
          const read = new ol.format.GeoJSON({ dataProjection: 'EPSG:4326', featureProjection: hd.proj }); shapes = { print, found: f.areas.map((a) => a.rings.length + ':' + a.area).join(), of: new Map(f.areas.map((a) => [a.id, read.readGeometry(to(a.rings))])) };
        }
        const st = styles(ol); const now = new Set(picked().map((a) => a.id));
        layer.source.addFeatures(list().filter((a) => a.id !== 'plan' || now.has(a.id)).map((a) => { const x = new ol.Feature(shapes.of.get(a.id)); x.set('dmProposal', a.id); x.setStyle(now.has(a.id) ? st.now.map((y) => { const z = y.clone(); z.setZIndex(1); return z; }) : st.left); return x; }));
      }
      /** The map moved to a proposal that lies outside what it shows. */
      function look(a) { const hd = o.map(); const g = a && shapes && shapes.of.get(a.id); if (!hd || !hd.alive() || !g) return; const ext = g.getExtent(); if (!hd.ol.extent.containsExtent(hd.view.calculateExtent(hd.map.getSize()), ext)) hd.view.fit(ext, { size: hd.map.getSize(), padding: [60, 60, 60, 60] }); }
      function point(on) {
        if (on === s.pointing) return; const hd = o.map(); if (on && (!hd || !hd.alive())) return;
        if (on) o.before(); s.pointing = on;
        if (on) arm(); else disarm();
        draw(); o.hinted();
      }
      function arm() {
        const hd = o.map(); if (!hd) return; hd.setInteractive(false); hd.el.setAttribute('data-plan-proposals-pick', '');
        const key = hd.map.on('click', (/** @type {any} */ e) => {
          // The smallest one there: an area within another is chosen by itself.
          const hits = layer ? layer.source.getFeatures().filter((x) => x.getGeometry().intersectsCoordinate(e.coordinate)) : []; if (!hits.length) return;
          const id = hits.sort((a, b) => a.getGeometry().getArea() - b.getGeometry().getArea())[0].get('dmProposal');
          setTimeout(() => { if (!s.pointing) return; if (s.chosen.has(id)) s.chosen.delete(id); else s.chosen.add(id); s.at = id; mark(); draw(); }, 0);
        });
        armed = { hd, key };
      }
      function disarm() { if (!armed) return; armed.hd.ol.Observable.unByKey(armed.key); if (armed.hd.alive()) { armed.hd.setInteractive(true); armed.hd.el.removeAttribute('data-plan-proposals-pick'); } armed = null; }

      // ---- what the person does ---------------------------------------------------------------------------------------
      async function find() {
        const k = kept(); if (!k || s.busy) return; const id = s.plan; const stop = new AbortController(); s.busy = stop; s.error = ''; point(false); draw();
        try {
          const least = Number(String(s.least).replace(/\s/g, '').replace(',', '.'));
          const got = await proposals.find(id, k, { lines: s.lines, least: least > 0 ? least : undefined, signal: stop.signal });
          if (gone || s.plan !== id) return;
          s.chosen.clear(); s.at = ''; s.out = false; shapes = null; s.busy = null;
          const n = got.areas.filter((a) => a.id !== 'plan').length; const said = n ? t('planfind.done', { n }) : t('planfind.nothing'); shell.log(said, n ? 'ok' : 'warn'); ui.toast.show(said, { kind: n ? 'ok' : 'warn', timeout: 7000 });
          await o.reload();
        } catch (err) { s.busy = null; if (!gone) { failed(err); draw(); } } finally { if (s.busy === stop) s.busy = null; }
      }
      /** The sheet's designations read into the areas: the reading's own parts are fetched after consent the first time. */
      async function marks() {
        const f = found(); if (!f || s.busy) return; const id = s.plan; const stop = new AbortController(); s.busy = stop; s.reading = true; s.error = ''; point(false); draw(); let engine = /** @type {any} */ (null);
        try {
          engine = await D.ensure(['ocr'], () => D.require('engines/ocr')); if (stop.signal.aborted) return;
          const got = await proposals.readMarks(id, f, (picture) => engine.read(picture, { language: 'sv', words: true, sparse: true }), stop.signal); if (gone || s.plan !== id) return;
          const said = got.texts ? t('planfind.marks.done', { n: got.texts, areas: got.areas }) : t('planfind.marks.none'); shell.log(said, got.texts ? 'ok' : 'warn'); ui.toast.show(said, { kind: got.texts ? 'ok' : 'warn', timeout: 7000 });
          await o.reload();
        } catch (err) { if (!gone) failed(err); } finally { if (engine) engine.terminate(); s.reading = false; if (s.busy === stop) s.busy = null; if (!gone) draw(); }
      }
      const guard = (fn) => async () => { if (s.saving) return; s.saving = true; s.error = ''; draw(); try { await fn(); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 9000 }); shell.log(String((err && err.message) || err), 'error'); } finally { s.saving = false; if (!gone) { mark(); draw(); } } };
      /** On to the next one after those gone from the list. @param {any[]} done */
      function next(done) { const all = list(); const i = all.findIndex((a) => a.id === done[done.length - 1].id); const gone = new Set(done.map((a) => a.id)); const rest = all.filter((a) => !gone.has(a.id)); const to = all.slice(i + 1).find((a) => !gone.has(a.id)) || rest[0]; s.at = to ? to.id : ''; s.chosen.clear(); }
      const approve = guard(async () => {
        const f = found(); const areas = picked(); const as = target(); if (!f || !areas.length || !as) return;
        const p = as === BOUNDARY ? null : usable().find((x) => x.id === as); const spec = p ? await o.specOf(p) : { kind: BOUNDARY, label: t('plan.type.planomrade') };
        const got = await proposals.approve(s.plan, f, areas.map((a) => a.id), spec, { join: s.join });
        next(areas); s.as = '';
        const said = t('planfind.approved', { n: got.ids.length, name: spec.label }) + (got.cut ? ' ' + t('planfind.cut') : ''); shell.log(said, 'ok'); ui.toast.show(said, { kind: 'ok' });
        await o.reload(); o.changed();
      });
      const leave = (out) => guard(async () => { const f = found(); const areas = picked(); if (!f || !areas.length) return; await proposals.leave(s.plan, f.key, areas.map((a) => a.id), out); next(areas); await o.reload(); });
      /** What an approval makes of the proposal: the person's choice, else the provision whose designation stands in the area, else what the sheet's areas of the same colour have become. */
      function target() {
        const f = found(); const a = one(); if (!a) return ''; if (s.as && (s.as === BOUNDARY || usable().some((p) => p.id === s.as))) return s.as;
        if (a.id === 'plan') return BOUNDARY;
        const said = proposals.named(a, usable()); if (said) return said.id;
        if (!a.colour || !f) return '';
        const rows = new Map(o.rows().map((r) => [String(r.objektid), r])); const like = f.areas.filter((x) => x !== a && proposals.sameColour(x, a)).flatMap((x) => x.as || []).map((id) => rows.get(id)).filter((r) => r && r.objekttyp === 'anvandning');
        const p = usable().find((x) => work.drawn(like, x).length); return p ? p.id : '';
      }

      // ---- the panel ----------------------------------------------------------------------------------------------------
      const button = (id, icon, on, more = {}) => basic.button(Object.assign({ label: t('planfind.' + id), icon, size: 'sm', title: t('planfind.' + id), ['data-planfind-' + id]: '', onClick: on }, more));
      const select = (attr, label, options, value, change) => { const x = /** @type {any} */ (h('dm-select', { label, ['data-planfind-' + attr]: '' })); x.options = options; x.value = value; x.addEventListener('change', () => change(x.value)); return x; };
      const tell = (key, params, attr = key) => h('p', { class: 'dm-help dm-small', 'data-planfind-note': attr, text: t('planfind.' + key, params) });
      function draw() {
        if (gone || !s.shown) return;
        const k = kept(); if (!k) { replace(el, tell('nosheet')); return; }
        const f = found(); const all = list(); const now = one(); const some = picked(); const several = some.length > 1; const parts = [];
        const many = sheets(); const nameOf = (x) => { const d = (ctx.store.get().datasets || []).find((y) => y.id === x.dataset); return [d ? d.name : x.dataset, x.kind === 'pdf' ? t('planfind.page', { n: x.page || 1 }) : x.file].filter(Boolean).join(', '); };
        if (many.length > 1) parts.push(select('sheet', t('planscan.sheet'), many.map((x) => ({ value: scan.keyOf(x), label: nameOf(x) })), scan.keyOf(k), (v) => { s.key = v; s.chosen.clear(); s.at = ''; mark(); draw(); }));
        parts.push(tell('note'));
        const least = /** @type {any} */ (h('dm-input', { label: t('planfind.least'), inputmode: 'decimal', placeholder: t('planfind.least.auto'), 'data-planfind-least': '' })); least.value = s.least; least.addEventListener('input', () => { s.least = least.value; });
        parts.push(h('div', { class: 'dm-row-wrap' }, select('lines', t('planfind.lines'), proposals.LINES.map((v) => ({ value: v, label: t('planfind.lines.' + v) })), s.lines, (v) => { s.lines = v; }), least));
        parts.push(h('div', { class: 'dm-row-wrap' }, s.busy ? button('stop', 'x', () => { if (s.busy) s.busy.abort(); }) : button(f ? 'again' : 'find', 'scan-line', () => { find(); }, { 'data-planfind-run': '' }), f && !s.busy && !f.vector && f.areas.some((a) => a.id !== 'plan') ? button('marks', 'scan-line', () => { marks(); }) : null));
        if (s.busy) parts.push(h('dm-progress', { indeterminate: true, said: true, label: t(s.reading ? 'planfind.marks.busy' : 'planfind.busy') }));
        if (s.error) parts.push(h('p', { class: 'dm-error dm-small', text: s.error }));
        if (f && !s.busy) {
          const have = ids(); const count = (x) => f.areas.filter((a) => proposals.stateOf(a, have) === x).length; const out = count('out');
          parts.push(h('p', { class: 'dm-small', 'data-planfind-count': '', text: t('planfind.count', { left: count(''), ok: count('ok'), out }) }));
          if (f.cut) parts.push(tell('cutoff'));
          if (f.small) parts.push(h('p', { class: 'dm-warn dm-small', 'data-planfind-small': String(f.small), text: t('planscan.small.read', { n: i18n.formatNumber(f.small) }) }));
          if (out || s.out) { const sw = /** @type {any} */ (h('dm-switch', { label: t('planfind.showout'), 'data-planfind-showout': '' })); sw.checked = s.out; sw.addEventListener('change', () => { s.out = sw.checked; s.chosen.clear(); s.at = ''; mark(); draw(); }); parts.push(sw); }
          if (now) {
            // By id: the notes may be read anew between two calls (G668).
            const i = all.findIndex((a) => a.id === now.id); const step = (d) => { const a = all[(i + d + all.length) % all.length]; s.at = a.id; s.chosen.clear(); s.as = ''; mark(); look(a); draw(); };
            const alike = all.filter((a) => a.id !== 'plan' && proposals.sameColour(a, now)); const kv = /** @type {any} */ (h('dm-kv')); const sum = some.reduce((v, a) => v + proposals.groundArea(k, a), 0);
            const label = several ? t('planfind.several', { n: some.length }) : now.id === 'plan' ? t('planfind.whole') : t('planfind.one', { n: i + 1, all: all.length });
            kv.items = [{ label: t('planfind.size'), value: metres(sum) }, several || now.part ? null : { label: t('planfind.seen'), value: `${i18n.formatNumber(Math.round(now.seen * 100))} %` },
              several || !now.sign ? null : { label: t('planfind.sign'), value: t('planfind.sign.' + (now.sign === 'hatch' && now.across ? 'crossed' : now.sign)) }, several || !now.texts.length ? null : { label: t('planfind.texts'), value: now.texts.join(', ') }].filter(Boolean);
            const swatch = !several && now.colour ? h('span', { class: 'dm-layer-swatch', 'aria-hidden': 'true' }) : null; if (swatch) swatch.style.background = now.colour;
            const provisions = usable(); const as = target(); const accept = button('approve', 'check', approve, { variant: 'primary', loading: s.saving, disabled: as && !s.saving ? null : true });
            const choice = select('as', t('planfind.as'), [{ value: '', label: t('planfind.as.none') }, { value: BOUNDARY, label: t('plan.type.planomrade') }].concat(provisions.map((p) => ({ value: p.id, label: `${t('plan.type.' + p.kind)}: ${[p.mark, p.original].filter(Boolean).join(' ')}`.slice(0, 90) }))), as, (v) => { s.as = v; draw(); });
            const join = several ? /** @type {any} */ (h('dm-switch', { label: t('planfind.join'), 'data-planfind-join': '' })) : null; if (join) { join.checked = s.join; join.addEventListener('change', () => { s.join = join.checked; }); }
            parts.push(h('div', { class: 'dm-stack-sm', 'data-planfind-one': now.id }, h('div', { class: 'dm-row-wrap' }, swatch, h('strong', { text: label }), button('prev', 'chevron-left', () => step(-1), { variant: 'ghost', 'icon-only': true }), button('next', 'chevron-right', () => step(1), { variant: 'ghost', 'icon-only': true })), kv,
              !several && now.part ? tell('part') : null,
              !several && !now.part && now.seen < 0.9 ? h('p', { class: 'dm-warn dm-small', 'data-planfind-unseen': '', text: t('planfind.unseen') }) : null,
              h('div', { class: 'dm-row-wrap' }, button('point', 'mouse-pointer-2', () => point(!s.pointing), { pressed: s.pointing ? 'true' : 'false', disabled: o.map() ? null : true }), alike.length > 1 && now.id !== 'plan' ? button('alike', 'square-check-big', () => { s.chosen = new Set(alike.map((a) => a.id)); mark(); draw(); }) : null, s.chosen.size ? button('none', 'square', () => { s.chosen.clear(); mark(); draw(); }) : null),
              s.out ? null : choice, s.out || provisions.length ? null : tell('noprovisions'), join,
              h('div', { class: 'dm-row-wrap' }, s.out ? button('back', 'undo-2', leave(false)) : accept, s.out ? null : button('leave', 'eye-off', leave(true), { disabled: s.saving ? true : null }))));
          } else parts.push(tell(s.out ? 'noneout' : f.areas.length ? 'all' : 'nothing', undefined, 'end'));
        }
        const focus = /** @type {any} */ (document.activeElement); const held = focus && el.contains(focus) ? focus.closest('dm-button, dm-select, dm-switch, dm-input') : null; const attr = held ? held.getAttributeNames().find((x) => /^data-planfind-/.test(x)) : '';
        replace(el, ...parts);
        // Built anew after each answer, the focus stays on the same control.
        if (attr) { const again = /** @type {any} */ (el.querySelector(`[${attr}]`)); const to = again && (again.querySelector('button, select, input') || again); if (to && !to.disabled) to.focus(); }
      }
      return {
        el, state: s, draw, find,
        /** The step opened or closed, for the plan shown now. @param {boolean} on */
        show(on) { const id = o.ds().id; if (s.plan !== id) { if (s.busy) s.busy.abort(); s.plan = id; s.key = ''; s.at = ''; s.as = ''; s.chosen.clear(); s.busy = null; s.error = ''; shapes = null; } if (!on && s.pointing) { s.pointing = false; disarm(); o.hinted(); } s.shown = on; mark(); if (on) draw(); return el; },
        /** The plan's map was drawn anew. */
        mapDrawn() { layer = null; armed = null; if (s.pointing) arm(); mark(); },
        escape() { if (!s.pointing) return false; point(false); return true; },
        /** The lines found, for what is drawn by hand to snap to. */
        snapSources: () => (s.shown && layer && layer.hd.alive() ? [layer.source] : []),
        get busy() { return s.pointing; }, hint: () => (s.pointing ? t('planfind.pointing') : ''),
        destroy() { gone = true; if (s.busy) s.busy.abort(); disarm(); if (layer && layer.hd.alive()) layer.hd.map.removeLayer(layer.layer); },
      };
    }
    return { create };
  });
})();
