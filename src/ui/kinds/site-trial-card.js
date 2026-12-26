// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Prova en plats in Kontrollera (P-460): the building is dropped on the map (or on coordinates), turned if wanted, and tried
 * there against what the workspace holds: the plan, the map layers and the buildings around (data/site-trial). The answer names
 * the basis, what speaks against the building, and always what the app cannot tell. The model is not moved: its place is set in
 * Placera på kartan. The map is drawn when the person opens it, without a background until one is chosen and consented to.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/site-trial-card', ['ui/base', 'ui/basic', 'ui/i18n', 'data/geo', 'data/plan-basis', 'data/site-trial', 'viz/ol-map', 'ui/viz/basemap-choice', 'ui/kinds/plan-check-card', 'ui/consent-way'], (base, basic, i18n, geo, planBasis, siteTrial, olMap, basemapChoice, planCheckCard, consentWay) => {
    const { h, t, replace } = base;
    const HEIGHT = 320;
    const FIT_ZOOM = 19;
    /** The least side of a picture fetched for the background, in metres. */
    const SITE_SIDE = 250;
    const num = (v, d = 1) => i18n.formatNumber(Number(v) || 0, { maximumFractionDigits: d });
    const KIND = { against: 'error', proposal: 'warn', unknown: 'warn', mapped: 'warn', location: 'warn', weigh: 'warn', clear: 'ok' };
    const STATUS = { ok: 'ok', fail: 'error', unknown: 'warn' };
    /** What no plan, layer or model in the app answers, always told. */
    const CANNOT = ['decision', 'fit', 'nuisance', 'services', 'property', 'ground'];

    /**
     * @param {any} ctx shell context @param {any} ds the model @param {{tileFactory?: any}} [options]
     * @returns {{el: HTMLElement, state: any, drop: (e: number, n: number) => Promise<void>, open: () => Promise<void>, destroy: () => void}}
     */
    function create(ctx, ds, options = {}) {
      const { ui, store, shell } = ctx;
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-card': 'site-trial' });
      const mapEl = basemapChoice.calmWheel(h('div', { 'data-site-trial-map': '' }));
      const s = { open: false, e: '', n: '', turn: '0', basemap: 'none', bases: /** @type {any[]} */ ([]), note: '', busy: false, error: '', result: /** @type {any} */ (null) };
      let seq = 0; let runs = 0; let gone = false;
      let handle = /** @type {any} */ (null); let marks = /** @type {any} */ (null);
      const list = () => store.get().datasets || [];
      const read = (v) => { const x = String(v).trim().replace(/\s/g, '').replace(',', '.'); return x ? Number(x) : NaN; };

      // ---- the map ---------------------------------------------------------------------------------------------------
      /** The outlines of the workspace's plans, so that the person sees where there is one. */
      async function outlines() {
        const shapes = [];
        for (const d of planBasis.plansIn(list())) {
          if (d.plan && d.plan.slag === 'oversiktsplan') continue;
          try {
            for (const a of (await planBasis.planOf(d)).areas) for (const rings of a.polys) shapes.push({ type: 'Polygon', coordinates: rings.map((r) => r.map((p) => geo.swerefToWgs84(p[0], p[1]))) });
          } catch (err) { D.log('site-trial', err); }
        }
        return shapes;
      }
      function mark(fit) {
        if (marks) { marks.remove(); marks = null; }
        if (!handle) return;
        const ring = s.result ? s.result.building.ringLonLat : [];
        const e = read(s.e); const n = read(s.n);
        const shape = ring.length > 3 ? { type: 'Polygon', coordinates: [ring] } : Number.isFinite(e) && Number.isFinite(n) ? { type: 'Point', coordinates: geo.swerefToWgs84(e, n) } : null;
        if (!shape) return;
        marks = handle.mark([shape], { width: 3, fillOpacity: 0.35, radius: 6 });
        if (fit && marks.extent) handle.fitExtent(marks.extent, { pad: 2, maxZoom: FIT_ZOOM });
      }
      async function draw() {
        const my = ++seq;
        if (handle) { handle.finalize(); handle = null; marks = null; }
        mapEl.replaceChildren();
        if (!s.open || gone) return;
        try {
          const chart = { kind: 'map', name: '', map: { layers: [], basemap: s.basemap, custom: { url: '', attribution: '' }, legend: false, height: HEIGHT } };
          const hd = await olMap.create(mapEl, chart, { height: HEIGHT, fitMaxZoom: FIT_ZOOM, tileFactory: options.tileFactory });
          if (my !== seq || gone) { hd.finalize(); return; }
          handle = hd;
          hd.map.updateSize();
          const shapes = await outlines();
          if (my !== seq || gone) return;
          const plans = hd.mark(shapes, { width: 1, fillOpacity: 0.05 });
          if (plans.extent && !s.e) hd.fitExtent(plans.extent, { pad: 0.2, maxZoom: FIT_ZOOM });
          hd.map.on('singleclick', (ev) => { const [lon, lat] = hd.toLonLat(ev.coordinate); const at = geo.wgs84ToSweref(lon, lat); drop(at[0], at[1]); });
          mark(true);
          const [west, south, east, north] = hd.viewBox();
          s.bases = await basemapChoice.options({ box: { minX: west, minY: south, maxX: east, maxY: north } });
          if (my !== seq) return;
          if (hd.info.basemapView) { await basemapChoice.drawView(hd, { load: true, minSide: SITE_SIDE, redraw: () => draw() }); if (my !== seq) return; }
          // Refused, the map has no background: the choice says so, and the same one can be chosen again.
          if (hd.info.basemapDenied) s.basemap = 'none';
          s.note = [hd.info.basemapDenied ? t('map.basemap.denied') : '', hd.info.basemapKey ? basemapChoice.keyNotice(hd.info) : ''].filter(Boolean).join(' ');
        } catch (err) { if (my === seq) s.note = String((err && err.message) || err); }
        if (my === seq) render();
      }

      // ---- the trial -------------------------------------------------------------------------------------------------
      async function go() {
        const spot = { e: read(s.e), n: read(s.n), turn: String(s.turn).trim() ? read(s.turn) : 0 };
        const my = ++runs;
        s.error = ''; s.result = null; s.busy = false;
        if (![spot.e, spot.n, spot.turn].every(Number.isFinite)) { s.error = t('sitetrial.err.spot'); render(); return; }
        s.busy = true; render(); mark(false);
        let result = null; let error = '';
        try { result = await siteTrial.run(ds.id, spot, list()); } catch (err) { error = String((err && err.message) || err); D.log('site-trial', err); }
        if (my !== runs || gone) return;  // the building was dropped somewhere else meanwhile
        s.busy = false; s.result = result; s.error = error;
        render(); mark(false);
      }
      /** The building dropped on a place, in SWEREF 99 TM, and tried there. @param {number} e @param {number} n */
      function drop(e, n) { s.e = String(Math.round(e * 10) / 10); s.n = String(Math.round(n * 10) / 10); return go(); }

      // ---- the card --------------------------------------------------------------------------------------------------
      function field(key, attrs = {}) {
        const i = /** @type {any} */ (h('dm-input', Object.assign({ label: t('sitetrial.' + key), value: s[key], inputmode: 'decimal', 'data-site-trial-field': key }, attrs)));
        i.addEventListener('input', () => { s[key] = String(i.value || ''); });
        i.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); go(); } });
        return i;
      }
      function finding(f) {
        const { title, said, parts, assumed } = planCheckCard.wordsOf(f);
        return h('li', { class: 'dm-stack-xs', 'data-site-trial-finding': f.check, 'data-site-trial-status': f.status },
          h('div', { class: 'dm-row-wrap' }, h('dm-badge', { kind: STATUS[f.status] || null, text: t('plancheck.status.' + f.status) }), h('strong', { text: title })),
          f.text ? h('p', { class: 'dm-small', text: f.text }) : null,
          h('p', { class: 'dm-help dm-small', text: [said].concat(parts, assumed || []).join(' ') }));
      }
      function resultPart(r) {
        const v = r.verdict;
        const silent = r.conditions.filter((c) => !c.inside && !c.hole && c.distance === null);
        const said = r.conditions.filter((c) => !silent.includes(c));
        const cannot = CANNOT.map((k) => t('sitetrial.cannot.' + k));
        if (r.missing.length) cannot.push(t('sitetrial.cannot.layers', { list: r.missing.map((k) => t('plancheck.cond.theme.' + k)).join(', ') }));
        if (silent.length) cannot.push(t('sitetrial.cannot.silent', { list: silent.map((c) => c.layer).join(', ') }));
        if (!r.neighbours) cannot.push(t('sitetrial.cannot.buildings'));
        const order = { fail: 0, unknown: 1, ok: 2 };
        return h('div', { class: 'dm-stack-sm', 'data-site-trial-result': v.key },
          h('div', { class: 'dm-row-wrap', role: 'status' }, h('dm-badge', { kind: KIND[v.key], text: t('sitetrial.verdict.' + v.key) }), r.plan ? h('strong', { text: r.plan.name || r.plan.namn }) : null,
            !r.plan && r.basis.mapped && r.basis.mapped.length ? h('strong', { text: r.basis.mapped.map((m) => [m.beteckning, m.namn].filter(Boolean).join(' ')).filter(Boolean).slice(0, 3).join(', ') }) : null),
          h('p', { class: 'dm-small', text: t('sitetrial.verdict.' + v.key + '.help') }),
          v.conditions.length ? h('p', { class: 'dm-warn dm-small', 'data-site-trial-inside': v.conditions.join(' '), text: t('sitetrial.inside', { list: v.conditions.map((k) => t('plancheck.cond.theme.' + k)).join(', ') }) }) : null,
          h('p', { class: 'dm-help dm-small', text: t('sitetrial.building', { area: num(r.building.area, 0), height: num(r.building.height) }) }),
          r.findings.length ? h('ul', { class: 'dm-stack-sm dm-plancheck-findings' }, r.findings.slice().sort((a, b) => order[a.status] - order[b.status]).map(finding)) : null,
          said.length ? h('h4', { text: t('plancheck.conditions') }) : null,
          said.length ? planCheckCard.conditionsList(said, num) : null,
          r.neighbours ? planCheckCard.neighboursPart(r.neighbours, num) : null,
          h('h4', { text: t('sitetrial.cannot') }),
          h('ul', { class: 'dm-stack-xs', 'data-site-trial-cannot': r.missing.join(' ') }, cannot.map((text) => h('li', { class: 'dm-small', text }))));
      }
      function render() {
        if (gone) return;
        const choices = [{ value: 'none', label: t('map.basemap.none') }, { value: 'osm', label: t('map.basemap.osm') }].concat(s.bases);
        const noPlan = !planBasis.plansIn(list()).length;
        const focused = el.contains(document.activeElement) && document.activeElement ? document.activeElement.closest('[data-site-trial-field]') : null;
        const key = focused ? focused.getAttribute('data-site-trial-field') : '';
        replace(el,
          h('h3', { text: t('sitetrial.title') }),
          h('p', { class: 'dm-help', text: t('sitetrial.help') }),
          noPlan ? h('div', { class: 'dm-row-wrap', 'data-site-trial-noplan': '' }, h('span', { class: 'dm-help dm-small', text: t('sitetrial.noplan') }),
            ui.button({ label: t('sitetrial.fetch'), icon: 'download', size: 'sm', variant: 'ghost', title: t('sitetrial.fetch.hint'), 'data-site-trial-fetch': '', onClick: () => { store.set({ pendingImportSource: 'geodata' }); shell.activate('inhamta'); } })) : null,
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t(s.open ? 'sitetrial.map.close' : 'sitetrial.map.open'), icon: 'map', size: 'sm', title: t('sitetrial.map.hint'), 'data-site-trial-open': '', onClick: () => { s.open = !s.open; render(); draw(); } }),
            s.open ? basic.select(t('map.basemap'), choices, s.basemap, async (v) => { if (v !== 'none' && !(await basemapChoice.ensure(v))) { render(); return; } s.basemap = v; draw(); }, { inline: '', 'data-site-trial-basemap': '' }) : null),
          s.open ? h('p', { class: 'dm-help dm-small', text: t('sitetrial.map.help') }) : null,
          mapEl,
          s.note ? h('p', { class: 'dm-help dm-xs', text: s.note }) : null,
          h('div', { class: 'dm-form-grid' }, field('e'), field('n'), field('turn', { title: t('sitetrial.turn.hint') })),
          h('div', null, ui.button({ label: t('sitetrial.run'), icon: 'scan-line', size: 'sm', loading: s.busy, title: t('sitetrial.run.hint'), 'data-site-trial-run': '', onClick: go })),
          s.error ? h('p', { class: 'dm-error dm-small', 'data-site-trial-error': '', text: s.error }) : null, consentWay.button(s.error, go),
          s.result ? resultPart(s.result) : null);
        const again = key ? el.querySelector(`[data-site-trial-field="${key}"]`) : null;
        const input = again ? /** @type {any} */ (again.querySelector('input') || again) : null;
        if (input) input.focus();
      }
      render();
      return { el, state: s, drop, open: async () => { s.open = true; render(); await draw(); }, destroy: () => { gone = true; seq++; runs++; if (handle) { handle.finalize(); handle = null; } } };
    }
    return { CANNOT, create };
  });
})();
