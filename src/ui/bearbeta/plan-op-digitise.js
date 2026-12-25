// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Digitalisera äldre plan* in a comprehensive plan's inspector (P-1127, P-1129): the way from an old plan's map to a digital one, as a list
 * of steps where none locks the next: the plan's facts and its original, the map in its place (ui/bearbeta/plan-scan, or a GeoTIFF of
 * the workspace), the legend's colours pointed out in the map with what each became, the areas found by them gone through one at a
 * time (data/op-digitise), the plan geometry, and the two results: the file to Geodataplattformen, which for a plan that was not digital
 * from the start has the plan geometry alone, and the working material with every area, in the app and in GeoPackage. The plan's text, its
 * links to the areas, the description of the digitising and the review come between (ui/bearbeta/plan-op-finish, P-1131). A person who only
 * wants the file to the platform says so first, and has the steps that it needs.
 *
 * It has the same shape as ui/bearbeta/plan-digitise, which is the detailed plan's: `finder` is what works in the map.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-op-digitise', ['ui/base', 'ui/basic', 'data/op-digitise', 'data/op-catalog', 'data/op-model', 'data/plan', 'data/plan-work', 'viz/theme', 'data/op-headings', 'ui/bearbeta/plan-op-finish', 'data/geo'], (base, basic, op, opCatalog, model, plan, work, theme, headings, last, geo) => {
    const { h, t, i18n, replace } = base;
    const STEPS = Object.freeze(['papers', 'sheet', 'legend', 'find', 'boundary', 'text', 'links', 'describe', 'review', 'result']);
    /** What the file to the platform needs by itself. */
    const FILE = new Set(['papers', 'sheet', 'boundary', 'describe', 'result']);
    const SKIP = 'skip'; const OPEN = 'open';
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();

    /**
     * @param {any} ctx shell context
     * @param {{ds: () => any, rows: () => any[], info: () => any, editor: any, openScan: () => void, scanning: () => boolean, editFacts: () => Promise<any>, changed: () => void, ready: () => void, map: () => any, before: () => void, hinted: () => void, overlays: any, askAi?: (o: any) => void}} o
     *   as ui/bearbeta/plan-digitise takes them; overlays: the other datasets shown over the plan; askAi: opens the plan's AI panel
     */
    function create(ctx, o) {
      const { ui, shell } = ctx;
      const el = h('div', { class: 'dm-stack-sm', 'data-op-digitise': '' });
      const s = { id: '', read: false, notes: work.normalize(null), open: '', map: '', least: '', at: '', chosen: new Set(), out: false, pointing: /** @type {''|'colour'|'frame'|'area'} */ (''), corner: /** @type {number[]|null} */ (null), step: '', busy: /** @type {AbortController|null} */ (null), saving: false, error: '' };
      let gone = false; let armed = /** @type {any} */ (null); let layer = /** @type {any} */ (null); let shapes = /** @type {any} */ (null); let shown = false;
      const maps = () => op.maps(ctx.store.get().datasets, s.notes);
      /** The map worked with: the one chosen, else one that is begun, else the plan's own sheet. */
      const map = () => { const all = maps(); return all.find((m) => op.keyOf(m) === s.map) || all.find((m) => s.notes.found.some((f) => f.key === op.keyOf(m))) || all.find((m) => m.own) || null; };
      const entry = () => { const m = map(); return m ? op.entryOf(s.notes, m) : null; };
      const ids = () => new Set(o.rows().map((r) => String(r.objektid)));
      const says = (a) => { const e = entry(); return (e && e.legend.find((r) => r.id === a.row)) || null; };
      const list = () => { const e = entry(); if (!e) return []; const have = ids(); return e.areas.filter((a) => op.stateOf(a, have) === (s.out ? 'out' : '')); };
      const one = () => { const all = list(); return all.find((a) => a.id === s.at) || all[0] || null; };
      const picked = () => { const all = list(); const some = all.filter((a) => s.chosen.has(a.id)); const now = one(); return some.length ? some : now ? [now] : []; };
      const size = (m2) => (m2 >= 1e5 ? t('opdigi.area.km2', { n: i18n.formatNumber(m2 / 1e6, { maximumFractionDigits: m2 < 1e7 ? 2 : 1 }) }) : t('planfind.area', { m2: i18n.formatNumber(m2, { maximumFractionDigits: 0 }) }));
      const tell = (message, kind = 'ok') => { shell.log(message, kind); ui.toast.show(message, { kind, timeout: kind === 'ok' ? 5000 : 9000 }); };
      /** One at a time; the buttons that start one are off meanwhile (`guarded`), so that no press is lost. */
      const guard = (fn) => Object.assign(async () => { if (s.saving) return; s.saving = true; draw(); try { await fn(); } catch (err) { tell(String((err && err.message) || err), 'error'); } finally { s.saving = false; if (!gone) { mark(); draw(); } } }, { guarded: true });

      async function load(id) {
        if (s.busy) s.busy.abort();
        Object.assign(s, { id, read: false, open: '', map: '', least: '', small: '', at: '', out: false, busy: null, error: '' }); s.chosen.clear(); point('');
        const notes = await work.read(id); if (s.id !== id || gone) return;
        s.notes = notes; s.read = true; o.ready();
      }
      const steps = () => (s.notes.steps.fileonly ? STEPS.filter((x) => FILE.has(x)) : STEPS);
      const finish = last.create(ctx, { id: () => s.id, notes: () => s.notes, rows: o.rows, info: o.info, reload, changed: o.changed, draw: () => { draw(); mark(); }, mark: () => mark(), look: (rows) => lookAt(rows), guard: (fn) => guard(fn), saving: () => s.saving, tell, askAi: o.askAi });
      async function reload() { const id = s.id; if (!id) return; const notes = await work.read(id); if (s.id !== id || gone) return; s.notes = notes; o.ready(); }

      // ---- the map --------------------------------------------------------------------------------------------------
      function styles(ol) {
        const tk = theme.tokens(); const line = (color, width, dash) => new ol.style.Stroke({ color, width, lineDash: dash }); const fill = (color, a) => new ol.style.Fill({ color: ol.color.asArray(color).slice(0, 3).concat([a]) });
        return { corner: new ol.style.Style({ image: new ol.style.Circle({ radius: 6, stroke: line(tk.background, 2), fill: fill(tk.accent, 1) }) }), left: new ol.style.Style({ stroke: line(tk.accent, 1.5, [6, 4]), fill: fill(tk.accent, 0.02) }), now: [new ol.style.Style({ stroke: line(tk.background, 5), zIndex: 1 }), new ol.style.Style({ stroke: line(tk.accent, 3, [10, 5]), fill: fill(tk.accent, 0.12), zIndex: 1 })] };
      }
      /** The proposals drawn over the plan while their step is open, the chosen ones on top. */
      function mark() {
        const hd = o.map(); const ol = /** @type {any} */ (globalThis).ol; if (gone || !ol || !hd || !hd.alive()) return;
        if (!layer || layer.hd !== hd) { const source = new ol.source.Vector(); const l = new ol.layer.Vector({ source, zIndex: hd.nextZ() }); hd.map.addLayer(l); layer = { hd, source, layer: l }; }
        layer.source.clear(); const e = entry(); const st = styles(ol);
        const geojson = new ol.format.GeoJSON({ dataProjection: 'EPSG:4326', featureProjection: hd.proj }); const add = (g, kind, style) => { const f = new ol.Feature(geojson.readGeometry(g)); f.set('dmStep', kind); f.setStyle(style); layer.source.addFeature(f); };
        for (const r of finish.areas(s.step)) { const g = geo.parseGeometry(r.geometri); if (g) add(g, s.step, st.now); }
        // The map's own part of the picture, and its first corner while the other is waited for.
        if (['legend', 'find'].includes(s.step) && e && e.frame) { const [a, b] = e.frame; add({ type: 'LineString', coordinates: [a, [b[0], a[1]], b, [a[0], b[1]], a] }, 'frame', st.left); }
        if (s.pointing === 'frame' && s.corner) add({ type: 'Point', coordinates: s.corner }, 'corner', st.corner);
        if (!shown || !e || !e.areas.length) return;
        if (!shapes || shapes.proj !== hd.proj || shapes.areas !== e.areas) { const read = new ol.format.GeoJSON({ dataProjection: 'EPSG:4326', featureProjection: hd.proj }); shapes = { proj: hd.proj, areas: e.areas, of: new Map(e.areas.map((a) => [a.id, read.readGeometry(op.shapeOf(e, a.rings))])) }; }
        const now = new Set(picked().map((a) => a.id));
        layer.source.addFeatures(list().map((a) => { const f = new ol.Feature(shapes.of.get(a.id)); f.set('dmProposal', a.id); f.setStyle(now.has(a.id) ? st.now : st.left); return f; }));
      }
      /** The map moved to a proposal that lies outside what it shows. */
      function look(a) { const hd = o.map(); const g = a && shapes && shapes.of.get(a.id); if (!hd || !hd.alive() || !g) return; const ext = g.getExtent(); if (!hd.ol.extent.containsExtent(hd.view.calculateExtent(hd.map.getSize()), ext)) hd.view.fit(ext, { size: hd.map.getSize(), padding: [60, 60, 60, 60] }); }
      /** The map moved to areas of the plan that lie outside what it shows. @param {any[]} rows */
      function lookAt(rows) {
        const hd = o.map(); const ol = /** @type {any} */ (globalThis).ol; if (!hd || !hd.alive() || !ol || !rows.length) return; const read = new ol.format.GeoJSON({ dataProjection: 'EPSG:4326', featureProjection: hd.proj }); const ext = hd.ol.extent.createEmpty();
        for (const r of rows) { const g = geo.parseGeometry(r.geometri); if (g) hd.ol.extent.extend(ext, read.readGeometry(g).getExtent()); }
        if (!hd.ol.extent.isEmpty(ext) && !hd.ol.extent.containsExtent(hd.view.calculateExtent(hd.map.getSize()), ext)) hd.view.fit(ext, { size: hd.map.getSize(), padding: [60, 60, 60, 60] });
      }
      /** The map shown over the plan, so that its colours can be pointed at. */
      async function overlay() { const m = map(); if (m && o.overlays && !o.overlays.shown.includes(m.id)) await o.overlays.toggle(m.id); }
      /** Point in the map: the legend's colours, the map's two corners, or the proposals; '' ends it. @param {''|'colour'|'frame'|'area'} what */
      function point(what) {
        if (what === s.pointing) return; const hd = o.map(); if (what && (!hd || !hd.alive())) return;
        if (what) o.before(); else readerOff(); disarm(); s.pointing = what; s.corner = null; if (what) arm(); const m = what === 'colour' ? map() : null; if (m) void op.fine(m); // read while the person moves to the legend
        mark(); draw(); o.hinted();
      }
      function arm() {
        const hd = o.map(); if (!hd || !hd.alive()) return; document.addEventListener('keydown', onEsc); hd.setInteractive(false); hd.el.setAttribute('data-plan-proposals-pick', '');
        const key = hd.map.on('click', (/** @type {any} */ e) => {
          if (s.pointing === 'colour') { const at = hd.ol.proj.toLonLat(e.coordinate, hd.proj); setTimeout(() => { colourAt(at).catch((err) => tell(String((err && err.message) || err), 'error')); }, 0); return; }
          if (s.pointing === 'frame') { const at = hd.ol.proj.toLonLat(e.coordinate, hd.proj); setTimeout(() => { cornerAt(at).catch((err) => tell(String((err && err.message) || err), 'error')); }, 0); return; }
          // The smallest one there: an area within another is chosen by itself.
          const hits = layer ? layer.source.getFeatures().filter((x) => x.getGeometry().intersectsCoordinate(e.coordinate)) : []; if (!hits.length) return;
          const id = hits.sort((a, b) => a.getGeometry().getArea() - b.getGeometry().getArea())[0].get('dmProposal');
          setTimeout(() => { if (s.pointing !== 'area') return; if (s.chosen.has(id)) s.chosen.delete(id); else s.chosen.add(id); s.at = id; mark(); draw(); }, 0);
        });
        armed = { hd, key };
      }
      /** Esc also with the focus elsewhere than in the map, as on the button that began it (G673); a dialog, a menu, a field and the map take it themselves. @param {KeyboardEvent} ev */
      function onEsc(ev) {
        if (ev.key !== 'Escape' || ev.defaultPrevented || document.querySelector('dialog[open], .dm-menu')) return;
        const hd = o.map(); const at = /** @type {any} */ (ev.target); if (!hd || !hd.el.isConnected || hd.el.contains(at) || (at.closest && at.closest('input, textarea, select'))) return;
        if (finder.escape()) ev.preventDefault();
      }
      function disarm() { document.removeEventListener('keydown', onEsc); if (!armed) return; armed.hd.ol.Observable.unByKey(armed.key); if (armed.hd.alive()) { armed.hd.setInteractive(true); armed.hd.el.removeAttribute('data-plan-proposals-pick'); } armed = null; }

      // ---- the legend -------------------------------------------------------------------------------------------------
      const swatch = (/** @type {number[]} */ colour, /** @type {any} */ hatch) => { const x = h('span', { class: 'dm-layer-swatch', 'aria-hidden': 'true' }); const lines = (angle, ground) => `repeating-linear-gradient(${angle}deg, ${op.hex(colour)} 0 1.5px, ${ground} 1.5px 4px)`; x.style.background = !hatch ? op.hex(colour) : hatch.across ? `${lines(hatch.across.angle, 'transparent')}, ${lines(hatch.angle, op.hex(hatch.ground))}` : lines(hatch.angle, op.hex(hatch.ground)); return x; };
      let asking = false;
      /** Whether the person has had a heading read: the rest are then read as they are pointed out. */ let readsOn = false;
      const reader = async (/** @type {Blob} */ picture, /** @type {any} */ how) => (await D.ensure(['ocr'], () => D.require('engines/ocr'))).read(picture, how);
      const readerOff = () => { if (readsOn && D.has && D.has('engines/ocr')) D.require('engines/ocr').terminate(); readsOn = false; };
      /** A colour pointed out: its row to be filled in, or the row that has the colour already. @param {number[]} at longitude, latitude */
      async function colourAt(at) {
        const m = map(); if (!m || asking) return; asking = true;
        try {
          const got = await op.pick(m, at); const legend = op.entryOf(s.notes, m).legend; const has = op.twin(legend, got.colour, undefined, got.hatch);
          await rowDialog(m, has || { id: 'c' + Date.now().toString(36), colour: got.colour, hatch: got.hatch, at, heading: '', skip: false, tema: '', typ: '' }, { has: !!has, sure: got.sure });
        } finally { asking = false; }
      }
      /** A corner of the map's own part pointed out; with the second one it is kept. @param {number[]} at longitude, latitude */
      async function cornerAt(at) {
        const m = map(); if (!m) return; if (!s.corner) { s.corner = at; mark(); o.hinted(); return; }
        const corners = [s.corner, at]; const [a, b] = corners.map((c) => op.placeOf(m).toPixel(c)); if (Math.abs(a[0] - b[0]) < 20 || Math.abs(a[1] - b[1]) < 20) throw new Error(t('opdigi.err.frame'));
        point(''); await op.keepFrame(s.id, m, corners); await reload(); mark(); draw();
      }
      /** What a colour means, written by the person. @param {any} m the map @param {any} row @param {{has: boolean, sure: boolean}} is */
      async function rowDialog(m, row, is) {
        const heading = /** @type {any} */ (h('dm-input', { label: t('opdigi.heading'), help: t('opdigi.heading.help'), 'data-opdigi': 'heading' })); heading.value = row.heading;
        const what = /** @type {any} */ (h('dm-select', { label: t('opdigi.what'), 'data-opdigi': 'what' })); what.options = [{ value: '', label: t('opdigi.what.none') }, { value: SKIP, label: t('opdigi.skip') }, { value: OPEN, label: t('opdigi.open') }].concat(op.groups().map(([value, label]) => ({ value, label }))); what.value = row.open ? OPEN : row.skip ? SKIP : row.tema; const none = () => !what.value || what.value === SKIP || what.value === OPEN;
        const typ = /** @type {any} */ (h('dm-select', { label: t('plan.field.innehallstyp'), help: t('opdigi.type.help'), 'data-opdigi': 'type' }));
        let turn = 0;
        async function types(keep) {
          const my = ++turn; const group = what.value; typ.hidden = none(); if (typ.hidden) return;
          const name = plan.OP_CATEGORIES[group]; const values = await opCatalog.valuesOf(name).catch(() => []); if (my !== turn) return;
          const all = values.length ? values : [name]; typ.options = (all.length > 1 ? [{ value: '', label: t('planfind.as.none') }] : []).concat(all.map((v) => ({ value: v, label: v }))); typ.value = all.includes(keep) ? keep : all.length > 1 ? '' : all[0];
        }
        what.addEventListener('change', () => { what.error = ''; typ.error = ''; types('').catch((err) => D.require('ui/overlays').failed(null, err)); }); typ.addEventListener('change', () => { typ.error = ''; });
        // What the words of the heading point to: proposals, which the person takes or not.
        const hints = h('div', { class: 'dm-stack-xs', 'data-opdigi-hints': '' }); let asked = 0;
        async function hint() {
          const my = ++asked; const list = await headings.suggest(heading.value).catch(() => []); if (my !== asked) return;
          replace(hints, ...(list.length ? [h('span', { class: 'dm-help dm-small', text: t('opdigi.hints') }), h('div', { class: 'dm-row-wrap' }, ...list.map((x) => basic.button({ label: x.typ === x.group ? x.typ : `${x.typ} (${x.group})`, size: 'sm', title: t('opdigi.hints.why', { word: x.why }), 'data-opdigi-hint': x.typ, onClick: () => { what.value = x.tema; what.error = ''; typ.error = ''; types(x.typ).catch((err) => D.require('ui/overlays').failed(null, err)); } })))] : []));
        }
        let typed = false; heading.addEventListener('input', () => { typed = true; hint(); }); await hint();
        // The words beside the box, read on this computer when the person asks; then for each new box too, while its field is empty.
        const readNote = h('p', { class: 'dm-help dm-small', role: 'status', 'data-opdigi-read-note': '', hidden: '' }); const say = (/** @type {string} */ text) => { readNote.textContent = text; readNote.hidden = !text; };
        async function readBeside(/** @type {boolean} */ asked) {
          reading.loading = true; say(t('opdigi.read.reading')); let got = '';
          try { got = await op.wordsBeside(m, row, reader); readsOn = true; } catch (err) { say(String((err && err.message) || err)); return; } finally { reading.loading = false; }
          if (gone || (typed && !asked)) { say(''); return; } if (got) { heading.value = got; typed = false; hint(); } say(t(got ? 'opdigi.read.done' : 'opdigi.read.none'));
        }
        const reading = /** @type {any} */ (basic.button({ label: t('opdigi.read'), icon: 'file-text', size: 'sm', title: t('opdigi.read.tip'), 'data-opdigi-read': '', onClick: () => { void readBeside(true); } }));
        if (readsOn && !is.has && !row.heading) void readBeside(false);
        const body = h('div', { class: 'dm-stack', 'data-opdigi-dialog': '' }, h('div', { class: 'dm-row-wrap' }, swatch(row.colour, row.hatch), h('span', { class: 'dm-small', text: t(is.has ? 'opdigi.colour.has' : row.hatch ? 'opdigi.hatch' : 'opdigi.colour') })), is.sure ? null : h('p', { class: 'dm-warn dm-small', 'data-opdigi-unsure': '', text: t('opdigi.unsure') }), heading, h('div', { class: 'dm-row-wrap' }, reading), readNote, hints, what, typ);
        await types(row.typ);
        const check = () => { what.error = what.value ? '' : t('opdigi.err.what'); typ.error = !none() && !typ.value ? t('opdigi.err.type') : ''; const bad = [what, typ].find((x) => x.error); if (bad) bad.focus(); return !bad; };
        const ok = await ui.dialog.open({ title: t('opdigi.colour.title'), body, actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), value: true, variant: 'primary', check }] });
        if (ok !== true || gone) return;
        const next = Object.assign({}, row, { heading: heading.value, skip: none(), open: what.value === OPEN, tema: none() ? '' : what.value, typ: none() ? '' : typ.value });
        const legend = op.entryOf(await work.read(s.id), m).legend; const at = legend.findIndex((r) => r.id === row.id);
        await op.keepLegend(s.id, m, at < 0 ? legend.concat([next]) : legend.map((r) => (r.id === row.id ? next : r))); await reload();
      }
      const off = (on) => (on.guarded && s.saving ? { disabled: true } : {});
      const small = (id, icon, on, more = {}) => basic.button(Object.assign({ label: t('opdigi.' + id), icon, size: 'sm', title: t('opdigi.' + id), ['data-opdigi-' + id]: '', onClick: on }, off(on), more));
      const found = (id, icon, on, more = {}) => basic.button(Object.assign({ label: t('planfind.' + id), icon, size: 'sm', title: t('planfind.' + id), ['data-opdigi-' + id]: '', onClick: on }, off(on), more));
      const iconic = { variant: 'ghost', 'icon-only': true };
      function legendParts() {
        const m = map(); const e = entry(); if (!m || !e) return [note('nomap')];
        const rows = e.legend.map((r) => h('div', { class: 'dm-row', 'data-opdigi-row': r.id }, swatch(r.colour, r.hatch), h('div', { class: 'dm-stack-xs dm-grow' }, h('span', { class: 'dm-small', text: r.heading || t('opdigi.noheading') }), h('span', { class: 'dm-help dm-small', text: r.open ? t('opdigi.open') : r.skip ? t('opdigi.skip') : r.typ || t('opdigi.what.none') })),
          small('edit', 'pencil', guard(() => rowDialog(m, r, { has: false, sure: true })), iconic), small('remove', 'trash-2', guard(async () => { await op.keepLegend(s.id, m, op.entryOf(s.notes, m).legend.filter((x) => x.id !== r.id)); await reload(); }), iconic)));
        return [note('legend.note'), ...rows, h('div', { class: 'dm-row-wrap' }, small('point', 'mouse-pointer-2', () => { if (s.pointing === 'colour') point(''); else overlay().then(() => point('colour')).catch((err) => tell(String((err && err.message) || err), 'error')); }, { pressed: s.pointing === 'colour' ? 'true' : 'false', disabled: o.map() ? null : true, variant: rows.length ? undefined : 'primary' })),
          note(e.frame ? 'frame.has' : 'frame.note'), h('div', { class: 'dm-row-wrap' }, small('frame', 'square-dashed', () => { if (s.pointing === 'frame') point(''); else overlay().then(() => point('frame')).catch((err) => tell(String((err && err.message) || err), 'error')); }, { pressed: s.pointing === 'frame' ? 'true' : 'false', disabled: o.map() ? null : true }),
            e.frame ? small('frameoff', 'x', guard(async () => { await op.keepFrame(s.id, m, null); await reload(); })) : null)];
      }

      // ---- the areas -----------------------------------------------------------------------------------------------------
      async function find() {
        const m = map(); if (!m || s.busy) return; const id = s.id; const stop = new AbortController(); s.busy = stop; s.error = ''; point(''); draw();
        try {
          const least = Number(String(s.least).replace(/\s/g, '').replace(',', '.')); const got = await op.find(id, m, { least: least > 0 ? least : null, signal: stop.signal });
          if (gone || s.id !== id) return;
          s.chosen.clear(); s.at = ''; s.out = false; s.busy = null; tell(got.areas.length ? t('planfind.done', { n: got.areas.length }) : t('opdigi.nothing'), got.areas.length ? 'ok' : 'warn'); await reload();
        } catch (err) { if (!(err && err.name === 'AbortError')) s.error = String((err && err.message) || err); } finally { if (s.busy === stop) s.busy = null; if (!gone && s.id === id) draw(); }
      }
      /** On to the next one after those gone from the list. @param {any[]} done */
      function next(done) { const all = list(); const i = all.findIndex((a) => a.id === done[done.length - 1].id); const rest = all.filter((a) => !done.includes(a)); const to = all.slice(i + 1).find((a) => rest.includes(a)) || rest[0]; s.at = to ? to.id : ''; s.chosen.clear(); }
      const approve = guard(async () => {
        const e = entry(); const areas = picked(); if (!e || !areas.length) return; const made = await op.approve(s.id, e.key, areas.map((a) => a.id)); const names = Array.from(new Set(areas.map((a) => (says(a) || {}).typ))).join(', ');
        next(areas); tell(t('planfind.approved', { n: made.length, name: names })); await reload(); o.changed();
      });
      const leave = (out) => guard(async () => { const e = entry(); const areas = picked(); if (!e || !areas.length) return; await op.leave(s.id, e.key, areas.map((a) => a.id), out); next(areas); await reload(); });
      /** The number in a field, 0 when it is empty; null, with the field saying so, when it is none (G675). @param {any} el */
      function numberIn(el) { const v = Number(String(el.value).replace(/\s/g, '').replace(',', '.')); const ok = Number.isFinite(v) && v >= 0; el.error = ok ? '' : t('opdigi.err.number'); return ok ? v : null; }
      /** The small areas left out in one step (P-1127): under which size, how many they are and how much of the map, and all of them back again. @param {any} e @param {Set<string>} have */
      function smallParts(e, have) {
        const swept = op.sweptOf(e, have); if (!swept.length && !op.under(e, Infinity, have).ids.length) return [];
        const field = /** @type {any} */ (h('dm-input', { label: t('opdigi.small.under'), help: t('opdigi.small.help'), inputmode: 'decimal', 'data-opdigi': 'small' })); field.value = s.small || i18n.formatNumber(op.smallest(e));
        const told = h('p', { class: 'dm-small', role: 'status', 'data-opdigi-small-count': '' }); const got = () => { const m2 = numberIn(field); return m2 === null ? null : op.under(e, m2, have); };
        const act = small('sweep', 'eye-off', guard(async () => { const x = got(); if (!x) { field.focus(); return; } if (!x.ids.length) return; await op.sweep(s.id, e.key, x.ids); s.chosen.clear(); s.at = ''; await reload(); }), { label: t('opdigi.sweep'), title: t('opdigi.sweep.tip') });
        const say = () => { const x = got(); told.textContent = x ? t('opdigi.small.count', { n: x.ids.length, left: op.under(e, Infinity, have).ids.length - x.ids.length, area: size(x.area), share: i18n.formatNumber(100 * x.share, { maximumFractionDigits: 1 }) }) : ''; act.toggleAttribute('disabled', !x || !x.ids.length); };
        field.addEventListener('input', () => { s.small = field.value; say(); }); say();
        return [h('div', { class: 'dm-stack-sm', 'data-opdigi-smalls': '' }, field, told, h('div', { class: 'dm-row-wrap' }, act, swept.length ? small('unsweep', 'undo-2', guard(async () => { await op.leave(s.id, e.key, swept, false); await reload(); }), { label: t('opdigi.unsweep', { n: swept.length }), title: t('opdigi.unsweep.tip') }) : null))];
      }
      function findParts() {
        const e = entry(); if (!e || !e.legend.some((r) => !r.skip)) return [note('nolegend')];
        const parts = [note('find.note'), h('p', { class: 'dm-warn dm-small', 'data-opdigi-interpreted': '', text: t('opdigi.find.interpreted') })]; const least = /** @type {any} */ (h('dm-input', { label: t('planfind.least'), inputmode: 'decimal', placeholder: t('planfind.least.auto'), 'data-opdigi': 'least' })); least.value = s.least; least.addEventListener('input', () => { s.least = least.value; least.error = ''; }); least.addEventListener('change', () => { numberIn(least); });
        const sure = /** @type {any} */ (h('dm-input', { label: t('opdigi.sure'), help: t('opdigi.sure.help'), inputmode: 'decimal', 'data-opdigi': 'sure' })); const had = op.uncertaintyOf(s.notes, e); sure.value = had ? i18n.formatNumber(had) : '';
        sure.addEventListener('change', () => { const m = map(); if (!m) return; const v = numberIn(sure); if (v === null) return; op.keepUncertainty(s.id, m, v > 0 ? v : null).then(reload).catch((err) => tell(String((err && err.message) || err), 'error')); });
        parts.push(least, sure, h('div', { class: 'dm-row-wrap' }, s.busy ? found('stop', 'x', () => { if (s.busy) s.busy.abort(); }) : found(e.day ? 'again' : 'find', 'scan-line', () => { if (numberIn(least) === null) { least.focus(); return; } find(); }, { 'data-opdigi-run': '' })));
        if (s.busy) parts.push(h('dm-progress', { indeterminate: true, said: true, label: t('opdigi.busy') }));
        if (s.error) parts.push(h('p', { class: 'dm-error dm-small', text: s.error }));
        if (!e.day || s.busy) return parts;
        const have = ids(); const count = (x) => e.areas.filter((a) => op.stateOf(a, have) === x).length; const out = count('out'); const all = list(); const now = one(); const some = picked(); const several = some.length > 1;
        parts.push(h('p', { class: 'dm-small', 'data-opdigi-count': '', text: t('planfind.count', { left: count(''), ok: count('ok'), out }) })); if (e.cut) parts.push(h('p', { class: 'dm-help dm-small', text: t('planfind.cutoff') }));
        if (e.small) parts.push(h('p', { class: 'dm-warn dm-small', 'data-opdigi-small': String(e.small.n), text: t(e.small.sheet ? 'planscan.small.read' : 'opdigi.small', { n: i18n.formatNumber(e.small.n) }) }));
        if (out || s.out) { const sw = /** @type {any} */ (h('dm-switch', { label: t('planfind.showout'), 'data-opdigi-showout': '' })); sw.checked = s.out; sw.addEventListener('change', () => { s.out = sw.checked; s.chosen.clear(); s.at = ''; mark(); draw(); }); parts.push(sw); }
        if (!s.out) parts.push(...smallParts(e, have));
        if (!now) { parts.push(h('p', { class: 'dm-help dm-small', 'data-opdigi-end': '', text: t(s.out ? 'planfind.noneout' : e.areas.length ? 'planfind.all' : 'opdigi.nothing') })); return parts; }
        const place = all.findIndex((x) => x.id === now.id); const step = (d) => { const a = all[(place + d + all.length) % all.length]; s.at = a.id; s.chosen.clear(); mark(); look(a); draw(); };
        const row = says(now) || { colour: [255, 255, 255], heading: '', typ: '', tema: '' }; const kv = /** @type {any} */ (h('dm-kv')); const alike = all.filter((a) => a.row === now.row);
        kv.items = [{ label: t('opdigi.heading'), value: several ? Array.from(new Set(some.map((a) => (says(a) || {}).heading || t('opdigi.noheading')))).join(', ') : row.heading || t('opdigi.noheading') }, { label: t('opdigi.becomes'), value: several ? Array.from(new Set(some.map((a) => (says(a) || {}).typ))).join(', ') : `${row.typ} (${plan.OP_CATEGORIES[row.tema] || row.tema})` },
          { label: t('planfind.size'), value: size(some.reduce((v, a) => v + op.groundArea(e, a), 0)) }, several ? null : { label: t('opdigi.clear'), value: `${i18n.formatNumber(Math.round(now.clear * 100))} %` }].filter(Boolean);
        parts.push(h('div', { class: 'dm-stack-sm', 'data-opdigi-one': now.id }, h('div', { class: 'dm-row-wrap' }, several ? null : swatch(row.colour, row.hatch), h('strong', { text: several ? t('planfind.several', { n: some.length }) : t('planfind.one', { n: place + 1, all: all.length }) }), found('prev', 'chevron-left', () => step(-1), iconic), found('next', 'chevron-right', () => step(1), iconic)), kv,
          !several && now.clear < 0.6 ? h('p', { class: 'dm-warn dm-small', 'data-opdigi-faint': '', text: t('opdigi.faint') }) : null,
          h('div', { class: 'dm-row-wrap' }, found('point', 'mouse-pointer-2', () => point(s.pointing === 'area' ? '' : 'area'), { 'data-opdigi-choose': '', pressed: s.pointing === 'area' ? 'true' : 'false', disabled: o.map() ? null : true }), alike.length > 1 ? found('alike', 'square-check-big', () => { s.chosen = new Set(alike.map((a) => a.id)); mark(); draw(); }) : null, s.chosen.size ? found('none', 'square', () => { s.chosen.clear(); mark(); draw(); }) : null),
          h('div', { class: 'dm-row-wrap' }, s.out ? found('back', 'undo-2', leave(false)) : found('approve', 'check', approve, { variant: 'primary', loading: s.saving }), s.out ? null : found('leave', 'eye-off', leave(true), { disabled: s.saving ? true : null }))));
        return parts;
      }

      // ---- the steps --------------------------------------------------------------------------------------------------------
      const outline = () => o.rows().some((r) => str(r.tema) === 'plangeometri' && r.geometri);
      /** What the file to the platform lacks of what is written about the plan. */
      function lacking() { const i = o.info() || {}; return [i.digitaltUrsprung === false ? '' : 'origin', model.underlagOf(i).some((u) => model.fold(u.typ) === 'översiktsplan' && u.dokument.length) ? '' : 'original'].filter(Boolean); }
      /** @param {string} id @returns {{state: ''|'done'|'warn', text: string}} */
      function stateOf(id) {
        const e = entry(); if (last.STEPS.includes(id)) return finish.stateOf(id);
        if (id === 'papers') { const l = lacking(); return !l.length ? { state: 'done', text: '' } : { state: begun() && l.includes('origin') ? 'warn' : '', text: t('opdigi.papers.count', { n: l.length }) }; }
        if (id === 'sheet') { const m = map(); return m ? { state: 'done', text: m.name } : { state: '', text: '' }; }
        if (id === 'legend') { const n = e ? e.legend.length : 0; return !e || !n ? { state: '', text: '' } : { state: e.legend.every(op.whole) ? 'done' : 'warn', text: t('opdigi.legend.count', { n }) }; }
        if (id === 'find') { if (!e || !e.areas.length) return { state: '', text: '' }; const have = ids(); const n = e.areas.filter((a) => op.stateOf(a, have)).length; return { state: n === e.areas.length ? 'done' : '', text: t('planfind.state', { n, all: e.areas.length }) }; }
        if (id === 'boundary') return { state: outline() ? 'done' : '', text: '' };
        return { state: '', text: t('opdigi.result.two') };
      }
      const note = (key, params) => h('p', { class: 'dm-help dm-small', 'data-opdigi-note': key, text: t('opdigi.' + key, params) });
      /** What the work is for: the file alone, or the areas and the text too. */
      function fileOnly() { const sw = /** @type {any} */ (h('dm-switch', { label: t('opdigi.fileonly'), title: t('opdigi.fileonly.hint'), 'data-opdigi-fileonly': '' })); sw.checked = !!s.notes.steps.fileonly; sw.addEventListener('change', () => { work.write(s.id, { steps: Object.assign({}, s.notes.steps, { fileonly: !!sw.checked }) }).then(reload).catch((err) => D.require('ui/overlays').failed(null, err)); }); return sw; }
      function bodyOf(id) {
        if (last.STEPS.includes(id)) return finish.parts(id);
        const facts = small('facts', 'file-text', guard(() => o.editFacts({ missing: lacking().map((k) => (k === 'origin' ? 'digitaltUrsprung' : 'underlag')) })));
        if (id === 'papers') { const l = lacking(); return [note('papers.note'), l.length ? h('ul', { class: 'dm-help dm-small', 'data-opdigi-lacking': l.join(' ') }, ...l.map((k) => h('li', { text: t('opdigi.papers.' + k) }))) : null, h('div', { class: 'dm-row-wrap' }, facts), fileOnly()]; }
        if (id === 'sheet') {
          const all = maps(); const m = map(); const which = all.length > 1 || (all.length && !m) ? /** @type {any} */ (h('dm-select', { label: t('opdigi.map'), 'data-opdigi': 'map' })) : null;
          if (which) { which.options = (m ? [] : [{ value: '', label: t('opdigi.map.none') }]).concat(all.map((x) => ({ value: op.keyOf(x), label: x.name }))); which.value = m ? op.keyOf(m) : ''; which.addEventListener('change', () => { s.map = which.value; s.chosen.clear(); s.at = ''; mark(); draw(); }); }
          return [note('sheet.note'), which, h('div', { class: 'dm-row-wrap' }, small('scan', 'map-pin', () => o.openScan(), { disabled: o.scanning() ? true : null }))];
        }
        if (id === 'legend') return legendParts();
        if (id === 'find') return findParts();
        if (id === 'boundary') return [note('boundary.note'), outline() ? null : h('div', { class: 'dm-row-wrap' }, small('draw', 'pencil', guard(() => o.editor.drawWith({ target: 'theme:plangeometri' }))))];
        const n = o.rows().filter((r) => !['plangeometri', 'underlag'].includes(str(r.tema))).length; const seen = finish.stateOf('review');
        return [n && seen.state !== 'done' ? h('p', { class: 'dm-warn dm-small', 'data-opdigi-unreviewed': '', text: t('opdigi.result.unreviewed') }) : null, h('div', { class: 'dm-stack-sm', 'data-opdigi-result': 'platform' }, h('h4', { text: t('opdigi.result.platform') }), note('result.platform.note'), lacking().includes('origin') ? h('p', { class: 'dm-warn dm-small', 'data-opdigi-origin': '', text: t('opdigi.result.origin') }) : null), h('div', { class: 'dm-stack-sm', 'data-opdigi-result': 'material' }, h('h4', { text: t('opdigi.result.material') }), note('result.material.note', { n })),
          h('div', { class: 'dm-row-wrap' }, small('check', 'list-checks', guard(() => shell.activate('kontrollera'))), small('export', 'file-output', guard(async () => { ctx.store.set({ openExport: { datasetId: s.id, format: 'plan-oversiktsplan' } }); await shell.activate('exportera'); })))];
      }
      function draw() {
        if (gone) return; if (!s.read) { shown = false; replace(el); return; }
        const all = steps(); const states = all.map(stateOf); const first = all[states.findIndex((x) => x.state !== 'done')] || all[0]; const open = s.open || first;
        if (['colour', 'frame'].includes(s.pointing) && open !== 'legend') setTimeout(() => point(''), 0); if (s.pointing === 'area' && open !== 'find') setTimeout(() => point(''), 0);
        const was = shown; shown = open === 'find'; const before = s.step; s.step = open; if (was !== shown || before !== open) mark();
        const focus = /** @type {any} */ (document.activeElement); const held = focus && el.contains(focus) ? focus.closest('dm-button, dm-select, dm-switch, dm-input') : null; const attr = held ? held.getAttributeNames().find((x) => /^data-opdigi-/.test(x)) : '';
        replace(el, ...all.map((id, i) => {
          const st = states[i]; const on = id === open;
          return h('div', { class: 'dm-stack-sm', 'data-opdigi-step': id, 'data-state': st.state || 'left' },
            h('button', { type: 'button', class: 'dm-list-item', 'aria-expanded': String(on), onclick: () => { s.open = on ? 'none' : id; draw(); } }, h('span', { class: 'dm-list-main' }, h('span', { text: `${i + 1}. ${t('opdigi.step.' + id)}` }), st.text ? h('span', { class: 'dm-list-sub', text: st.text }) : null), st.state ? h('dm-badge', { kind: st.state === 'done' ? 'ok' : 'warn', text: t('plandig.state.' + st.state) }) : null),
            on ? h('div', { class: 'dm-stack-sm dm-plandig-body' }, ...bodyOf(id).filter(Boolean)) : null);
        }));
        // Built anew after each answer, the focus stays on the same control.
        if (attr) { const again = /** @type {any} */ (el.querySelector(`[${attr}]`)); const to = again && (again.querySelector('button, select, input') || again); if (to && !to.disabled) to.focus(); }
      }
      const begun = () => s.read && !!(work.begun(s.notes) || op.entries(s.notes).length);
      const finder = {
        /** The plan's map was drawn anew. */
        mapDrawn() { layer = null; armed = null; if (s.pointing) arm(); mark(); },
        escape() { if (!s.pointing) return false; point(''); return true; },
        get title() { return t(s.pointing !== 'area' ? 'opdigi.step.legend' : 'opdigi.step.find'); }, get busy() { return !!s.pointing; }, hint: () => (s.pointing === 'colour' ? t('opdigi.pointing') : s.pointing === 'frame' ? t(s.corner ? 'opdigi.framing.second' : 'opdigi.framing') : s.pointing ? t('planfind.pointing') : ''),
        snapSources: () => (shown && layer && layer.hd.alive() ? [layer.source] : []),
      };
      return {
        el, state: s, draw, finder, finish, reload, stateOf, find, colourAt, pointAt: point,
        /** The section for the plan shown now, its notes read when it is another plan. */
        refresh() { const id = o.ds().id; if (s.id !== id) load(id).catch((err) => D.log('plan-op-digitise', err)); finish.refresh(); draw(); mark(); return el; },
        get begun() { return begun() || (o.info() || {}).digitaltUrsprung === false; },
        destroy() { gone = true; readerOff(); if (s.busy) s.busy.abort(); disarm(); if (layer && layer.hd.alive()) layer.hd.map.removeLayer(layer.layer); },
      };
    }
    return { create, STEPS };
  });
})();
