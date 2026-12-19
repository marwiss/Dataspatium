// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Underlag* under a storey in plan (PLAN 15 f, K5, as Bonsai's and BIMCraft's underlays): a line under the plan in Bearbeta's model
 * view with the button *Underlag*, which opens the model's underlays on the storey shown. *Lägg till underlag* lists the workspace's
 * DXF drawings, image collections and PDF documents (data/underlays `candidates`); each underlay has *Visa*, its opacity, *Placering*
 * (origin, scale, rotation, the DXF's units or the PDF's page, the picture or document of a collection) and *Kalibrera*: two points
 * pointed at on the underlay and the two points of the model they are, pointed at in the plan or typed in, give the placement
 * (`twoPoint`). Pointing snaps as the modelling tools do, so a DXF's ends and the model's corners are hit exactly. The underlays are
 * kept in the model's `_meta` (data/underlays `write`), never in the IFC file (B-134); the plan draws them (viz/ol-storey
 * `setDrawing`), and a DXF's lines snap as the plan's do. The handle stays on the line's element as `_dmUnderlays` for the tests.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-underlays', ['ui/base', 'ui/basic', 'data/underlays'], (base, basic, underlays) => {
    const { h, t, i18n, replace } = base;
    /** Whether the panel was open, per model, while the app runs. @type {Map<string, boolean>} */
    const opened = new Map();
    /** How long after the last change the underlays are kept (ms). */
    const SAVE_DELAY = 400;
    /** How near (pixels) a point snaps when pointing. */
    const PICK = 10;
    /** The scale a picture or a page is laid at before it is placed: 1:100. */
    const PAPER_SCALE = 100;
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/[\s  ]/g, '').replace(',', '.'); return x && /^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(x) ? Number(x) : NaN; };
    const fmt = (v, digits = 4) => i18n.formatNumber(Number(v), { maximumFractionDigits: digits }).replace(/[\s  ]/g, '');
    const STEPS = ['own1', 'own2', 'model1', 'model2'];

    /**
     * The line of underlays under one storey's plan.
     * @param {any} ctx the shell's context (ui)
     * @param {{view: any, datasetId: string, storey: string, el: HTMLElement, datasets: () => any[]}} o the plan's handle (viz/ol-storey),
     *   the model, the storey's key, the element to draw in and the workspace's datasets
     * @returns {{state: any, destroy: () => void, ready: Promise<void>}}
     */
    function create(ctx, o) {
      const ui = { toast: ctx.ui.toast, button: basic.button, select: basic.select };
      const view = o.view;
      const s = {
        /** Every underlay of the model, on every storey. @type {any[]} */ items: [],
        open: !!opened.get(o.datasetId), placing: /** @type {any} */ (null), loading: new Set(), errors: new Map(),
        /** The units a DXF gives itself ($INSUNITS), per dataset. @type {Map<string, string>} */ fileUnits: new Map(),
        /** The files of a collection, per dataset. @type {Map<string, any[]>} */ files: new Map(),
        /** Kalibrera: the underlay, the step pointed at (or -1), its own points and the model's. */
        cal: /** @type {{item: any, step: number, own: Array<number[]|null>, model: Array<number[]|null>}|null} */ (null),
      };
      const keys = new WeakMap(); let nextKey = 0;
      const keyOf = (item) => { if (!keys.has(item)) keys.set(item, 'underlay-' + (++nextKey)); return keys.get(item); };
      let alive = true; let saveTimer = null;
      /** The tool the plan had before pointing, given back after. */
      let before = null; let pointer = null;
      const here = () => s.items.filter((x) => x.storey === o.storey);
      const nameOf = (item) => {
        const ds = (o.datasets() || []).find((d) => d.id === item.dataset);
        const base = ds ? ds.name : t('model.plan.underlays.gone');
        const file = item.file && s.files.has(item.dataset) && s.files.get(item.dataset).length > 1 ? ' · ' + item.file : '';
        return base + file + (item.kind === 'pdf' ? ' · ' + t('model.plan.underlays.page.n', { n: item.page || 1 }) : '');
      };
      const toast = (err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' });

      function save() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => { saveTimer = null; underlays.write(o.datasetId, s.items).catch((err) => { D.log('plan-underlays', err); toast(err); }); }, SAVE_DELAY);
      }
      /** Keeps the underlays now (tests, and when the view goes with a change waiting). */
      function flush() {
        if (!saveTimer) return Promise.resolve();
        clearTimeout(saveTimer); saveTimer = null;
        return underlays.write(o.datasetId, s.items);
      }

      /** Draws an underlay in the plan, read the first time it shows. @param {any} item */
      async function draw(item) {
        const key = keyOf(item);
        if (!item.visible) { view.drawingStyle(key, { visible: false }); return; }
        s.loading.add(key); s.errors.delete(key); render();
        try {
          const src = await underlays.sourceOf(item);
          if (!alive || !s.items.includes(item) || item.storey !== o.storey) return;
          if (src.kind === 'dxf') s.fileUnits.set(item.dataset, src.units || '');
          const geo = underlays.geometryOf(item, src);
          view.setDrawing(key, Object.assign(geo, { opacity: item.opacity, visible: item.visible }));
          if (src.kind === 'dxf' && src.cut) s.errors.set(key, t('model.plan.underlays.cut'));
        } catch (err) {
          D.log('plan-underlays', err);
          s.errors.set(key, String((err && err.message) || err));
          view.dropDrawing(key);
        } finally { s.loading.delete(key); if (alive) render(); }
      }
      /** The files of a collection, read once. @param {string} id @param {string} kind */
      async function filesOf(id, kind) {
        if (s.files.has(id)) return s.files.get(id);
        const ds = (o.datasets() || []).find((d) => d.id === id);
        const list = ds ? await underlays.filesOf(ds, kind) : [];
        s.files.set(id, list);
        return list;
      }

      /**
       * Lays a dataset under the storey: a DXF at its own coordinates in its units ($INSUNITS, else millimetres to be chosen), a
       * picture or a page at 1:100; one that would lie outside what the plan shows is moved to its middle.
       * @param {{id: string, kind: string}} c
       */
      async function add(c) {
        const item = underlays.normalize({ dataset: c.id, kind: c.kind, storey: o.storey, origin: [0, 0], scale: c.kind === 'dxf' ? 1 : PAPER_SCALE, rotation: 0, units: c.kind === 'dxf' ? 'mm' : undefined, opacity: 0.6, visible: true });
        if (c.kind !== 'dxf') { const files = await filesOf(c.id, c.kind); if (files[0]) item.file = files[0].name; }
        const src = await underlays.sourceOf(item);
        if (!alive) return null;
        if (src.kind === 'dxf' && src.units) item.units = src.units;
        const ext = underlays.extentOf(item, src);
        const size = view.map.getSize();
        const shown = size ? view.map.getView().calculateExtent(size) : null;
        const outside = shown && (ext[2] < shown[0] || ext[0] > shown[2] || ext[3] < shown[1] || ext[1] > shown[3]);
        if (outside || src.kind !== 'dxf') {
          const c0 = view.map.getView().getCenter() || [0, 0];
          item.origin = [Math.round((item.origin[0] + c0[0] - (ext[0] + ext[2]) / 2) * 1000) / 1000, Math.round((item.origin[1] + c0[1] - (ext[1] + ext[3]) / 2) * 1000) / 1000];
        }
        s.items.push(item);
        s.placing = item;
        save();
        await draw(item);
        return item;
      }
      function remove(item) {
        if (s.cal && s.cal.item === item) stopCalibration();
        view.dropDrawing(keyOf(item));
        s.items = s.items.filter((x) => x !== item);
        if (s.placing === item) s.placing = null;
        save(); render();
      }
      /** A changed placement, file or page: drawn anew and kept. */
      function changed(item) { save(); draw(item).catch((err) => D.log('plan-underlays', err)); }

      // ---- Kalibrera ----
      /** The point under a pixel in the storey's plane, snapped as the tools snap (ends, crossings, middles) within PICK pixels. */
      function pointAt(x, y) {
        const q = view.map.getCoordinateFromPixel([x, y]);
        const res = view.map.getView().getResolution() || 1;
        const hit = view.snapNear ? view.snapNear(view.toWorld(q), PICK * res, null, { ext: false, perp: false, on: false }) : null;
        return hit ? view.toPlan(hit.at) : q;
      }
      function marks() {
        if (!s.cal) { view.setSketch(null); return; }
        const tr = underlays.transformOf(s.cal.item);
        const pts = s.cal.own.filter(Boolean).map((p) => tr.to(p)).concat(s.cal.model.filter(Boolean));
        view.setSketch({ handles: pts.map((q) => view.toWorld(q)) });
      }
      function point(step) {
        if (!s.cal) return;
        s.cal.step = step;
        if (!pointer) {
          before = view.tool();
          pointer = {
            click: (x, y) => {
              if (!s.cal || s.cal.step < 0) return;
              const q = pointAt(x, y);
              const i = s.cal.step;
              if (i < 2) s.cal.own[i] = underlays.transformOf(s.cal.item).from(q);
              else s.cal.model[i - 2] = [Math.round(q[0] * 1e4) / 1e4, Math.round(q[1] * 1e4) / 1e4];
              const next = [0, 1, 2, 3].find((k) => (k < 2 ? !s.cal.own[k] : !s.cal.model[k - 2]));
              if (next === undefined) stopPointing(); else s.cal.step = next;
              marks(); render();
            },
            key: (ev) => { if (ev.key === 'Escape') { if (ev.preventDefault) ev.preventDefault(); stopPointing(); render(); } },
          };
        }
        view.setTool(pointer);
        render();
      }
      function stopPointing() {
        if (s.cal) s.cal.step = -1;
        if (pointer && view.tool() === pointer) view.setTool(before);
        pointer = null; before = null;
      }
      function calibrate(item) {
        stopCalibration();
        s.cal = { item, step: 0, own: [null, null], model: [null, null] };
        point(0);
      }
      function stopCalibration() { stopPointing(); s.cal = null; marks(); }
      /** The two pairs of points as a placement. */
      function applyCalibration() {
        const c = s.cal;
        if (!c || !c.own[0] || !c.own[1] || !c.model[0] || !c.model[1]) { ui.toast.show(t('model.plan.underlays.cal.missing'), { kind: 'warn' }); return false; }
        const got = underlays.twoPoint(c.own[0], c.own[1], c.model[0], c.model[1], c.item.units);
        if (!got) { ui.toast.show(t('model.plan.underlays.cal.same'), { kind: 'warn' }); return false; }
        Object.assign(c.item, got);
        const item = c.item;
        stopCalibration();
        changed(item);
        render();
        return true;
      }

      // ---- the line and its panel ----
      function field(label, value, onValue, attrs) {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value, inline: '', inputmode: 'decimal' }, attrs)));
        input.addEventListener('change', () => { const v = numberOf(input.value); if (Number.isFinite(v)) onValue(v); else render(); });
        return input;
      }
      function placement(item) {
        const parts = [
          field(t('model.plan.underlays.x'), fmt(item.origin[0]), (v) => { item.origin = [v, item.origin[1]]; changed(item); }, { title: t('model.plan.underlays.x.tip'), 'data-plan-underlay-field': 'x' }),
          field(t('model.plan.underlays.y'), fmt(item.origin[1]), (v) => { item.origin = [item.origin[0], v]; changed(item); }, { title: t('model.plan.underlays.y.tip'), 'data-plan-underlay-field': 'y' }),
          field(t('model.plan.underlays.scale'), fmt(item.scale, 6), (v) => { if (v > 0) { item.scale = v; changed(item); } else render(); }, { title: t(item.kind === 'dxf' ? 'model.plan.underlays.scale.dxf.tip' : 'model.plan.underlays.scale.tip'), 'data-plan-underlay-field': 'scale' }),
          field(t('model.plan.underlays.rotation'), fmt(item.rotation), (v) => { item.rotation = v; changed(item); }, { title: t('model.plan.underlays.rotation.tip'), 'data-plan-underlay-field': 'rotation' }),
        ];
        if (item.kind === 'dxf') {
          const own = s.fileUnits.get(item.dataset) || '';
          parts.push(ui.select(t('model.plan.underlays.units'), underlays.DXF_UNITS.concat(own && !underlays.DXF_UNITS.includes(own) ? [own] : []).map((u) => ({ value: u, label: t('model.plan.underlays.unit.' + u) + (u === own ? ' ' + t('model.plan.underlays.unit.file') : '') })), item.units,
            (v) => { item.units = v; changed(item); }, { inline: '', title: t(own ? 'model.plan.underlays.units.file.tip' : 'model.plan.underlays.units.tip'), 'data-plan-underlay-field': 'units' }));
        }
        const files = s.files.get(item.dataset) || [];
        if (item.kind !== 'dxf' && files.length > 1) {
          parts.push(ui.select(t(item.kind === 'pdf' ? 'model.plan.underlays.document' : 'model.plan.underlays.picture'), files.map((f) => ({ value: f.name, label: f.name })), item.file || files[0].name,
            (v) => { item.file = v; item.page = 1; changed(item); render(); }, { inline: '', 'data-plan-underlay-field': 'file' }));
        }
        if (item.kind === 'pdf') {
          const doc = files.find((f) => f.name === item.file) || files[0];
          const pages = (doc && doc.pages) || 1;
          parts.push(field(t('model.plan.underlays.page'), String(item.page || 1), (v) => { const n = Math.round(v); if (n >= 1 && n <= pages) { item.page = n; changed(item); } render(); },
            { inputmode: 'numeric', title: t('model.plan.underlays.page.tip', { n: pages }), 'data-plan-underlay-field': 'page' }));
        }
        return h('div', { class: 'dm-row-wrap', 'data-plan-underlay-placement': '' }, parts);
      }
      function calibration(item) {
        const c = s.cal;
        const row = (i) => {
          const done = i < 2 ? c.own[i] : c.model[i - 2];
          const pointing = c.step === i;
          const label = t('model.plan.underlays.cal.' + STEPS[i]);
          const cells = [h('span', { class: pointing ? 'dm-xs' : 'dm-help dm-xs', text: (pointing ? '› ' : '') + label })];
          cells.push(ui.button({ label: t('model.plan.underlays.cal.point'), icon: 'map-pin', size: 'sm', variant: 'ghost', active: pointing ? '' : null, title: t(i < 2 ? 'model.plan.underlays.cal.point.own.tip' : 'model.plan.underlays.cal.point.model.tip'), 'data-plan-underlay-cal-point': String(i), onClick: () => point(i) }));
          if (i < 2) cells.push(h('span', { class: 'dm-help dm-xs', 'data-plan-underlay-cal-own': String(i), text: done ? t('model.plan.underlays.cal.got') : '' }));
          else {
            for (const axis of [0, 1]) {
              cells.push(field(t(axis ? 'model.plan.underlays.y' : 'model.plan.underlays.x'), done ? fmt(done[axis]) : '', (v) => { const p = c.model[i - 2] || [0, 0]; p[axis] = v; c.model[i - 2] = p; if (c.step === i) stopPointing(); marks(); render(); },
                { title: t('model.plan.underlays.cal.typed.tip'), 'data-plan-underlay-cal-model': i - 2 + ':' + 'xy'[axis] }));
            }
          }
          return h('div', { class: 'dm-row-wrap', 'data-plan-underlay-cal-step': String(i) }, cells);
        };
        return h('div', { class: 'dm-stack-sm', 'data-plan-underlay-cal': '' },
          h('p', { class: 'dm-help dm-xs', text: t('model.plan.underlays.cal.hint') }),
          [0, 1, 2, 3].map(row),
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t('model.plan.underlays.cal.apply'), icon: 'check', size: 'sm', title: t('model.plan.underlays.cal.apply.tip'), 'data-plan-underlay-cal-apply': '', onClick: () => applyCalibration() }),
            ui.button({ label: t('common.cancel'), size: 'sm', variant: 'ghost', title: t('model.plan.underlays.cal.cancel.tip'), 'data-plan-underlay-cal-cancel': '', onClick: () => { stopCalibration(); render(); } })));
      }
      function entry(item) {
        const key = keyOf(item);
        const visible = /** @type {any} */ (h('dm-switch', { label: t('model.plan.underlays.visible'), title: t('model.plan.underlays.visible.tip'), 'data-plan-underlay-visible': '' }));
        visible.checked = item.visible;
        visible.addEventListener('change', () => {
          item.visible = !!visible.checked;
          if (item.visible && !view.drawingsShown().some((d) => d.key === key)) draw(item).catch((err) => D.log('plan-underlays', err));
          else view.drawingStyle(key, { visible: item.visible });
          save();
        });
        const opacity = /** @type {any} */ (h('dm-input', { type: 'range', min: '0', max: '100', step: '5', label: t('model.plan.underlays.opacity'), inline: '', title: t('model.plan.underlays.opacity.tip'), 'data-plan-underlay-opacity': '' }));
        opacity.value = String(Math.round(item.opacity * 100));
        opacity.addEventListener('input', () => { const v = numberOf(opacity.value); if (!Number.isFinite(v)) return; item.opacity = Math.min(1, Math.max(0, v / 100)); view.drawingStyle(key, { opacity: item.opacity }); save(); });
        const err = s.errors.get(key);
        return h('div', { class: 'dm-stack-sm dm-model-plan-underlay', 'data-plan-underlay': key, 'data-plan-underlay-kind': item.kind },
          h('div', { class: 'dm-row-wrap' },
            h('strong', { class: 'dm-xs', text: nameOf(item) }),
            s.loading.has(key) ? h('span', { class: 'dm-help dm-xs', text: t('model.plan.underlays.loading') }) : null,
            visible, opacity,
            ui.button({ label: t('model.plan.underlays.place'), icon: 'move', size: 'sm', variant: 'ghost', active: s.placing === item ? '' : null, title: t('model.plan.underlays.place.tip'), 'data-plan-underlay-place': '', onClick: () => { s.placing = s.placing === item ? null : item; if (s.placing && item.kind !== 'dxf') filesOf(item.dataset, item.kind).then(render).catch(toast); render(); } }),
            ui.button({ label: t('model.plan.underlays.calibrate'), icon: 'ruler', size: 'sm', variant: 'ghost', active: s.cal && s.cal.item === item ? '' : null, title: t('model.plan.underlays.calibrate.tip'), 'data-plan-underlay-calibrate': '', onClick: () => { if (s.cal && s.cal.item === item) stopCalibration(); else calibrate(item); render(); } }),
            ui.button({ label: t('model.plan.underlays.remove', { name: nameOf(item) }), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.plan.underlays.remove', { name: nameOf(item) }), 'data-plan-underlay-remove': '', onClick: () => remove(item) })),
          err ? h('p', { class: 'dm-error dm-xs', 'data-plan-underlay-error': '', text: err }) : null,
          s.placing === item ? placement(item) : null,
          s.cal && s.cal.item === item ? calibration(item) : null);
      }
      function render() {
        if (!alive) return;
        const list = here();
        const toggle = ui.button({ label: list.length ? t('model.plan.underlays.n', { n: i18n.formatNumber(list.length) }) : t('model.plan.underlays'), icon: 'image', size: 'sm', variant: 'ghost', active: s.open ? '' : null, title: t('model.plan.underlays.tip'), 'aria-expanded': s.open ? 'true' : 'false', 'data-plan-underlays-toggle': '',
          onClick: () => { s.open = !s.open; opened.set(o.datasetId, s.open); render(); } });
        if (!s.open) { replace(o.el, h('div', { class: 'dm-row-wrap' }, toggle)); return; }
        const free = underlays.candidates(o.datasets()).filter((c) => c.kind !== 'dxf' || !list.some((x) => x.dataset === c.id));
        let adder;
        if (free.length) {
          const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('model.plan.underlays.add'), inline: true, title: t('model.plan.underlays.add.tip'), 'data-plan-underlays-add': '' }));
          sel.options = [{ value: '', label: t('model.plan.underlays.add') }].concat(free.map((c) => ({ value: c.id + '|' + c.kind, label: c.name + ' (' + t('model.plan.underlays.kind.' + c.kind) + ')' })));
          sel.value = '';
          sel.addEventListener('change', () => {
            const [id, kind] = String(sel.value || '').split('|');
            const c = free.find((x) => x.id === id && x.kind === kind);
            if (c) add(c).catch((err) => { D.log('plan-underlays', err); toast(err); render(); });
          });
          adder = sel;
        } else adder = h('span', { class: 'dm-help dm-xs', 'data-plan-underlays-none': '', text: t('model.plan.underlays.none') });
        replace(o.el, h('div', { class: 'dm-row-wrap' }, toggle, adder), list.map(entry));
      }

      function destroy() {
        if (!alive) return;
        flush().catch((err) => D.log('plan-underlays', err));
        stopPointing();
        alive = false;
        delete /** @type {any} */ (o.el)._dmUnderlays;
      }
      view.onDestroy(destroy);
      render();
      const ready = (async () => {
        try { s.items = await underlays.read(o.datasetId); } catch (err) { D.log('plan-underlays', err); s.items = []; }
        if (!alive) return;
        render();
        await Promise.all(here().filter((x) => x.visible).map((x) => draw(x)));
        // The files of the collections shown, so that their names and pages can be chosen.
        await Promise.all(here().filter((x) => x.kind !== 'dxf').map((x) => filesOf(x.dataset, x.kind).catch(() => [])));
        if (alive) render();
      })();
      const api = { state: s, ready, add, remove, calibrate, point, applyCalibration, flush, keyOf, destroy };
      /** @type {any} */ (o.el)._dmUnderlays = api;
      return api;
    }
    return { create, PICK, PAPER_SCALE };
  });
})();
