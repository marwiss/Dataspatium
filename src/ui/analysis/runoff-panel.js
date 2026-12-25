// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Vattnets väg among the model tools in Analysera (Väg 28, analysis/runoff): the model's ground from above with the areas that lead to
 * one place each. A press on it, or a place given in figures, shows the way the water takes, where it ends and how much ground leads
 * there; the largest places are listed. What the surface alone cannot tell is said in the view. The way and its ground go into the model as
 * steps in Ändringar (analysis/runoff-steps, P-1962), where they are seen before they are kept.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/runoff-panel', ['ui/base', 'ui/analysis/flow-parts', 'viz/theme'], (base, parts, theme) => {
    const { h, t, replace } = base; const SHOWN = 10; const { n } = parts;
    const place = (/** @type {number[]} */ p) => t('runoff.place', { x: n(p[0], 1), y: n(p[1], 1), z: n(p[2], 2) });
    /** An area as a person reads it: square metres, or hectares when it is large. @param {number} v */
    const areaOf = (v) => (v >= 10000 ? t('runoff.ha', { n: n(v / 10000, 2) }) : t('runoff.m2', { n: n(v, 1) }));
    const col = (/** @type {string} */ key, /** @type {string} */ type) => ({ name: t('runoff.col.' + key), type }); const round = (/** @type {number|null} */ v) => (v === null ? null : Math.round(v * 1000) / 1000);
    /** Every place the water ends in, as a table to save. @param {any} build */
    const basinsOf = (build) => ({ columns: [col('kind', 'text'), { name: 'x', type: 'number' }, { name: 'y', type: 'number' }, { name: 'z', type: 'number' }, col('area', 'number'), col('deep', 'number'), col('filled', 'number')],
      rows: build.basins.map((/** @type {any} */ b) => [t('runoff.kind.' + b.kind), ...b.at.map(round), round(b.area), round(b.deep), b.filled]) });
    /** The way as a table to save: its places with the distance along it. @param {any} way */
    function wayOf(way) {
      let far = 0; return { columns: [col('far', 'number'), { name: 'x', type: 'number' }, { name: 'y', type: 'number' }, { name: 'z', type: 'number' }, col('over', 'number')],
        rows: way.path.map((/** @type {number[]} */ p, /** @type {number} */ i) => { if (i) far += Math.hypot(p[0] - way.path[i - 1][0], p[1] - way.path[i - 1][1]); return [round(far), round(p[0]), round(p[1]), round(p[2]), p[3]]; }) };
    }

    /** Where a way ends. @param {any} way */
    const sentence = (way) => t('runoff.ends.' + way.ends, { place: place(way.end) });

    /**
     * @param {any} ctx @param {any} ds the model's record @param {HTMLElement} host
     * @param {{isCurrent: () => boolean, save: (out: any) => void}} hooks
     */
    async function show(ctx, ds, host, hooks) {
      const { ui } = ctx; replace(host, h('dm-progress', { indeterminate: true, label: t('model.loading') }));
      const runoff = D.require('analysis/runoff'); const got = await runoff.groundsOf(ds.id); if (!hooks.isCurrent()) return;
      if (!got.terrains.length) { replace(host, h('p', { class: 'dm-help', 'data-runoff-none': '', text: t(got.unread ? 'runoff.unread' : 'runoff.none', { n: got.unread }) })); return; }
      const s = { ground: String(got.terrains[0].id), fill: runoff.FILL, x: NaN, y: NaN }; let water = /** @type {any} */ (null); let way = /** @type {any} */ (null); let seq = 0; let asked = 0;
      const canvas = /** @type {HTMLCanvasElement} */ (h('canvas', { class: 'dm-runoff-map', role: 'img', 'data-runoff-map': '' })); const answer = h('div', { class: 'dm-stack-xs', role: 'status' }); const below = h('div', { class: 'dm-stack-sm' }); const busy = h('div');
      const ground = /** @type {any} */ (h('dm-select', { label: t('runoff.ground'), 'data-runoff-ground': '' })); ground.options = got.terrains.map((/** @type {any} */ x) => ({ value: String(x.id), label: x.name || '#' + x.id })); ground.value = s.ground; ground.addEventListener('change', () => { s.ground = ground.value; s.x = s.y = NaN; void build(); });
      const fill = /** @type {any} */ (h('dm-input', { type: 'number', min: '0', max: '100', step: '0.05', label: t('runoff.fill'), help: t('runoff.fill.help'), 'data-runoff-fill': '' })); fill.value = String(s.fill);
      fill.addEventListener('change', () => { const v = Number(fill.value); if (fill.value !== '' && v >= 0) s.fill = Math.min(100, v); fill.value = String(s.fill); void build(); });
      const coord = (/** @type {'x'|'y'} */ key) => /** @type {any} */ (h('dm-input', { type: 'number', step: 'any', label: key.toUpperCase() + ' (m)', ['data-runoff-' + key]: '' })); const xs = coord('x'); const ys = coord('y');
      const go = ui.button({ label: t('runoff.show'), icon: 'arrow-down', size: 'sm', title: t('runoff.show.tip'), 'data-runoff-show': '', onClick: () => { if (xs.value !== '' && ys.value !== '' && Number.isFinite(Number(xs.value)) && Number.isFinite(Number(ys.value))) void ask(Number(xs.value), Number(ys.value)); } });

      /** A colour of the theme as three bytes. @param {string} color */
      function bytesOf(color) { const c = document.createElement('canvas'); c.width = c.height = 1; const g = /** @type {any} */ (c.getContext('2d', { willReadFrequently: true })); g.fillStyle = color; g.fillRect(0, 0, 1, 1); return g.getImageData(0, 0, 1, 1).data; }
      function paint() {
        const p = water.build.picture; const { width: w, height: v } = p; if (!w || !v) return; if (canvas.width !== w || canvas.height !== v) { canvas.width = w; canvas.height = v; }
        const g = /** @type {any} */ (canvas.getContext('2d')); const tk = theme.tokens(); const own = bytesOf(tk.accent); const no = way ? way.basin.no : -1; const image = g.createImageData(w, v); const d = image.data;
        for (let k = 0; k < p.whose.length; k++) {
          const b = p.whose[k]; if (b < 0) continue; const edge = (k % w && p.whose[k - 1] !== b) || (k >= w && p.whose[k - w] !== b); const grey = (120 + p.light[k] * 0.5) * (edge ? 0.7 : 1); const mix = b === no ? 0.45 : 0;
          for (let c = 0; c < 3; c++) d[k * 4 + c] = grey * (1 - mix) + own[c] * mix; d[k * 4 + 3] = 255;
        }
        g.putImageData(image, 0, 0); if (!way) return;
        const at = (/** @type {number[]} */ q) => [(q[0] - p.x0) / p.step, (p.y1 - q[1]) / p.step]; const scale = Math.max(1, Math.max(w, v) / 800);
        // The way on a light band, so that it shows on dark ground and light; dashed where it passes over a filled hollow.
        for (const [color, wide] of /** @type {Array<[string, number]>} */ ([[tk.background, 5], [tk.accent, 2.5]])) for (let i = 1; i < way.path.length; i++) { const [a, b] = [at(way.path[i - 1]), at(way.path[i])]; g.beginPath(); g.strokeStyle = color; g.lineWidth = wide * scale; g.lineCap = 'round'; g.setLineDash(way.path[i][3] ? [6 * scale, 6 * scale] : []); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
        g.setLineDash([]); [[way.path[0], false], [way.end, true]].forEach(([q, full]) => { const [x, y] = at(q); g.beginPath(); g.arc(x, y, 6 * scale, 0, 2 * Math.PI); g.lineWidth = 2.5 * scale; g.strokeStyle = tk.accent; g.fillStyle = full ? tk.accent : tk.background; g.fill(); g.stroke(); });
      }
      /** What the way says, in words. */
      function told() {
        const b = way.basin; const line = (/** @type {string} */ key, /** @type {string} */ text) => h('p', { class: 'dm-small', ['data-runoff-' + key]: '', text });
        replace(answer, h('p', { 'data-runoff-ends': way.ends, 'data-runoff-area': String(Math.round(b.area * 100) / 100) }, h('strong', { text: sentence(way) })),
          line('length', way.path.length > 1 ? t('runoff.length', { length: n(way.length, 1), drop: n(way.drop, 2) }) : t('runoff.still')), way.ends === 'lost' ? null : line('leads', b.area ? t('runoff.leads.' + (b.kind === 'flat' ? 'flat' : 'place'), { area: areaOf(b.area), share: n(100 * b.area / water.build.total, 1) }) : t('runoff.leads.none')),
          way.ends === 'low' && b.deep !== null ? line('deep', t('runoff.deep', { d: n(b.deep, 2) })) : null, way.path.some((/** @type {number[]} */ q) => q[3]) ? line('filled', t('runoff.over')) : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('runoff.save.way'), icon: 'table', size: 'sm', title: t('runoff.save.way.tip'), 'data-runoff-save-way': '', onClick: () => hooks.save(Object.assign(wayOf(way), { name: `${ds.name}: ${t('model.tool.runoff')}` })) }),
            way.path.length > 1 || b.area ? ui.button({ label: t('runoff.write'), icon: 'plus', size: 'sm', title: t('runoff.write.tip'), 'data-runoff-write': '', onClick: write }) : null));
      }
      /** The way and the ground that leads to it, to Ändringar. What cannot go there is said. */
      function write() {
        const xy = (/** @type {number[]} */ p) => `X ${n(p[0], 1)}, Y ${n(p[1], 1)}`; const x = got.terrains.find((/** @type {any} */ g) => String(g.id) === s.ground);
        const out = D.require('analysis/runoff-steps').stepsOf(way, water.build, x, { way: t('runoff.write.way', { place: xy(way.path[0]) }), zone: t('runoff.write.zone', { place: xy(way.end) }), wayKind: t('runoff.write.way.kind'), zoneKind: t('runoff.write.zone.kind'), schema: String((ds.model || {}).schema || '') });
        ui.toast.show(out.area !== null ? t('runoff.write.area', { area: areaOf(out.area), counted: areaOf(way.basin.area) }) : t('runoff.write.none.' + out.why), { kind: 'info' }); if (out.steps.length) parts.hand(ctx, ds.id, out.steps);
      }
      /** The water's way from a place. @param {number} x @param {number} y */
      async function ask(x, y) {
        const mine = ++asked; s.x = x; s.y = y; xs.value = String(Math.round(x * 1000) / 1000); ys.value = String(Math.round(y * 1000) / 1000); if (!water) return;
        try {
          const w = await water.at(x, y); if (mine !== asked || !host.contains(canvas)) return;
          way = w; paint(); if (w) told(); else replace(answer, h('p', { class: 'dm-help', 'data-runoff-outside': '', text: t('runoff.outside') }));
        } catch (err) { if (mine === asked && host.contains(canvas)) replace(answer, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) })); }
      }
      canvas.addEventListener('click', (ev) => { if (!water) return; const r = canvas.getBoundingClientRect(); const p = water.build.picture; void ask(p.x0 + (ev.clientX - r.left) / r.width * p.width * p.step, p.y1 - (ev.clientY - r.top) / r.height * p.height * p.step); });

      function drawBelow() {
        const b = water.build; const share = (/** @type {number} */ v) => t('runoff.share', { area: areaOf(v), share: n(b.total ? 100 * v / b.total : 0, 1) }); const x = got.terrains.find((/** @type {any} */ g) => String(g.id) === s.ground);
        const notes = [b.notes.upright ? t('runoff.note.upright', { n: n(b.notes.upright) }) : '', b.notes.doubled ? t('runoff.note.doubled', { n: n(b.notes.doubled) }) : '', x.poly ? t('runoff.note.poly', { n: n(x.poly) }) : '', b.sums.lost ? t('runoff.note.lost', { area: areaOf(b.sums.lost) }) : '', got.unread ? t('runoff.note.unread', { n: n(got.unread) }) : ''].filter(Boolean);
        canvas.setAttribute('aria-label', t('runoff.map', { n: b.basins.length + b.more }));
        replace(below, h('p', { class: 'dm-small', 'data-runoff-sums': [b.sums.low, b.sums.edge, b.sums.flat, b.total].map((v) => Math.round(v * 100) / 100).join(','), text: t('runoff.sums', { total: areaOf(b.total), low: share(b.sums.low), edge: share(b.sums.edge), flat: share(b.sums.flat) }) }),
          notes.length ? h('div', { class: 'dm-stack-xs', 'data-runoff-notes': '' }, notes.map((text) => h('p', { class: 'dm-small', text }))) : null,
          h('h4', { text: t('runoff.places') }), parts.table({ 'data-runoff-places': '' }, b.basins.slice(0, SHOWN), [{ head: t('runoff.col.kind'), cell: (/** @type {any} */ p) => t('runoff.kind.' + p.kind) }, { head: t('runoff.col.place'), cell: (/** @type {any} */ p) => place(p.at) }, { head: t('runoff.col.area'), right: true, cell: (/** @type {any} */ p) => areaOf(p.area) }, { head: t('runoff.col.deep'), right: true, cell: (/** @type {any} */ p) => n(p.deep, 2) },
            { head: '', cell: (/** @type {any} */ p) => ui.button({ label: t('runoff.show'), size: 'sm', variant: 'ghost', title: t('runoff.show.place'), 'data-runoff-place': String(p.no), onClick: () => { void ask(p.at[0], p.at[1]); } }) }]),
          b.basins.length + b.more > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: n(b.basins.length + b.more - SHOWN) }) }) : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('runoff.save'), icon: 'table', size: 'sm', title: t('runoff.save.tip'), 'data-runoff-save': '', onClick: () => hooks.save(Object.assign(basinsOf(b), { name: `${ds.name}: ${t('runoff.places')}` })) })));
      }
      async function build() {
        const mine = ++seq; asked++; water = null; way = null; replace(answer); replace(busy, h('dm-progress', { indeterminate: true, label: t('runoff.busy') }));
        try {
          const made = await runoff.open(got.terrains.find((/** @type {any} */ x) => String(x.id) === s.ground), { fill: s.fill }); if (mine !== seq) return;
          if (!hooks.isCurrent()) { made.close(); return; }
          water = made; replace(busy); drawBelow(); paint(); replace(answer, h('p', { class: 'dm-help', text: t('runoff.press') })); if (Number.isFinite(s.x)) await ask(s.x, s.y);
        } catch (err) { if (mine === seq && hooks.isCurrent()) { replace(busy, h('p', { class: 'dm-error dm-small', 'data-runoff-error': '', text: String((err && err.message) || err) })); replace(below); } }
      }
      // The worker holds the surface; it is let go when the view gives way to something else.
      const watch = new MutationObserver(() => { if (host.contains(canvas)) return; watch.disconnect(); seq++; if (water) water.close(); });
      replace(host, h('div', { class: 'dm-stack-sm', 'data-runoff': ds.id }, h('p', { class: 'dm-help dm-small', 'data-runoff-method': '', text: t('runoff.method') }), h('div', { class: 'dm-row-wrap' }, got.terrains.length > 1 ? ground : null, fill), busy, canvas, h('div', { class: 'dm-row-wrap' }, xs, ys, go), answer, below));
      watch.observe(host, { childList: true }); await build();
    }
    return { show, basinsOf, wayOf, areaOf, sentence };
  });
})();
