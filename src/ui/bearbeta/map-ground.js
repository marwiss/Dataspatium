// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The section *Mark, sikt och nät* under *Mät* in the map views' inspector (P-438): what the line or the area measured says about the
 * ground and the roads. For a line: its slope, the sight along it and the way between its ends along the lines of a dataset; for an
 * area: the volumes to dig and to fill to a level, and its slopes. The heights and the lines are datasets of the workspace that the
 * person chooses (data/ground-measure); nothing is fetched. The way and the place that hides the sight are drawn on the map, and
 * what is measured can be saved as a map layer of its own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/map-ground', ['ui/base', 'ui/basic', 'data/ground-measure', 'data/measure', 'data/datasets', 'viz/leaflet', 'viz/theme'], (base, basic, ground, measure, datasets, leaflet, theme) => {
    const { h, t, i18n, replace } = base;
    const number = (v, d) => i18n.formatNumber(v, { minimumFractionDigits: d, maximumFractionDigits: d });
    const metres = (v) => number(v, 2) + ' m';
    const percent = (v) => number(v, 1) + ' %';
    const cubic = (v) => number(v, v < 100 ? 1 : 0) + ' m³';
    /** A number the person wrote, with a comma or a point; null for an empty field. @param {any} v */
    const read = (v) => { const s = String(v === null || v === undefined ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.').replace('\u2212', '-'); const n = Number(s); return s && Number.isFinite(n) ? n : null; };

    /**
     * @param {any} ctx shell context (ui, shell, store)
     * @param {{handle: () => any, measured: () => {geometry: any, text: string}[], name?: () => string}} host the map (viz/ol-map's handle), the
     *   shapes measured in WGS 84 (ui/bearbeta/plan-measure's kept) and what the map is called
     */
    function create(ctx, host) {
      const { ui, shell } = ctx;
      const tx = measure.texts(i18n.formatNumber);
      const s = { heights: '', lines: '', eye: '1,7', target: '0', level: '', busy: '', key: '', result: /** @type {any} */ (null), error: '' };
      let lists = /** @type {any} */ (null); let marks = /** @type {any[]} */ ([]); let run = 0;
      const el = h('div', { class: 'dm-stack-sm', 'data-map-ground': '' });
      const lift = () => { for (const m of marks) { try { m.remove(); } catch (_e) { /* the map was drawn again */ } } marks = []; };
      /** The line or the area measured, or null for an angle, a point or nothing. */
      function shape() {
        const list = host.measured() || [];
        return list.length === 1 && /^(LineString|Polygon)$/.test(list[0].geometry.type) ? list[0].geometry : null;
      }
      async function load() {
        const all = (await datasets.list()).filter((d) => !d.trashed);
        lists = { heights: ground.candidates(all), lines: all.filter((d) => d.kind === 'layers' || ((!d.kind || d.kind === 'table') && leaflet.geometryColumn(d.columns || []))).map((d) => ({ id: d.id, name: d.name })) };
        if (!lists.heights.some((d) => d.id === s.heights)) s.heights = lists.heights.length ? lists.heights[0].id : '';
        if (!lists.lines.some((d) => d.id === s.lines)) s.lines = lists.lines.length ? lists.lines[0].id : '';
      }
      /** The ground under the shape, with room around it. @param {any} g */
      async function groundUnder(g) {
        const ds = await datasets.get(s.heights);
        const pts = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates; const xs = pts.map((p) => p[0]); const ys = pts.map((p) => p[1]);
        return ground.groundOf(ds, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
      }
      const missing = (n) => (n ? t('ground.missing', { n }) : '');
      /** What each button does: the rows, the notes and the marks of its result. */
      const WORK = {
        async profile(g) {
          const gr = await groundUnder(g); const r = ground.along(g.coordinates, gr);
          if (!r) throw new Error(t('ground.err.outside', { name: gr.name }));
          return { ground: gr, rows: [['measure3d.length', tx.length(r.length, true)], ['measure3d.start.height', r.start === null ? t('measure3d.none') : metres(r.start)], ['measure3d.end', r.end === null ? t('measure3d.none') : metres(r.end)],
            r.mean === null ? null : ['ground.slope.mean', percent(r.mean)], ['measure3d.steepest', t('measure3d.steepest.value', { percent: number(r.steepest, 1), at: tx.length(r.steepestAt, true) })], ['measure3d.min', metres(r.min)], ['measure3d.max', metres(r.max)], ['measure3d.climb', metres(r.climb)], ['measure3d.fall', metres(r.fall)]], notes: [missing(r.missing)] };
        },
        async sight(g) {
          const gr = await groundUnder(g); const eye = read(s.eye); const target = read(s.target);
          const r = ground.sight(g.coordinates, gr, { eye: eye === null ? undefined : eye, target: target === null ? undefined : target });
          if (!r || r.unknown) throw new Error(t('ground.err.outside', { name: gr.name }));
          const tk = theme.tokens(); const at = r.blocked;
          const lines = at ? [[[r.line[0], at.ll], tk.ok], [[at.ll, r.line[1]], tk.error]] : [[r.line, tk.ok]];
          return { ground: gr, rows: [['ground.sight', t(r.visible ? 'ground.sight.free' : 'ground.sight.hidden')], at ? ['ground.sight.at', tx.length(at.at, true)] : null, r.clear === null ? null : [r.clear < 0 ? 'ground.sight.over' : 'ground.sight.clear', metres(Math.abs(r.clear))],
            r.visible ? null : ['ground.sight.needed', metres(r.needed)], ['measure3d.distance', tx.length(r.length, true)]], notes: [t('ground.sight.basis'), missing(r.missing)], marks: lines.map(([c, color]) => ({ geometry: { type: 'LineString', coordinates: c }, color })) };
        },
        async route(g) {
          const ds = await datasets.get(s.lines); const c = g.coordinates; const r = await ground.route(ds ? await ground.linesOf(ds.id) : [], c[0], c[c.length - 1]);
          if (!r) throw new Error(t('ground.err.lines', { name: ds ? ds.name : '' }));
          return { rows: [['ground.route', r.found ? tx.length(r.length, true) : t('ground.route.none')], ['measure.straight', tx.length(r.straight, true)], r.found && r.straight > 0 ? ['ground.route.ratio', number(r.length / r.straight, 2)] : null, ['ground.route.start', tx.length(r.toStart, true)], ['ground.route.end', tx.length(r.toEnd, true)]],
            notes: [t('ground.route.basis', { name: ds.name })], marks: r.found && r.path.length > 1 ? [{ geometry: { type: 'LineString', coordinates: r.path }, color: theme.tokens().ok, fit: true }] : [] };
        },
        async volume(g) {
          const gr = await groundUnder(g); const level = read(s.level);
          if (level === null && s.level.trim()) throw new Error(t('ground.err.level'));
          const r = await ground.volume(g.coordinates, gr, level);
          if (!r) throw new Error(t('ground.err.outside', { name: gr.name }));
          return { ground: gr, rows: [[level === null ? 'ground.level.mean' : 'ground.level', metres(r.level)], ['ground.over', cubic(r.over)], ['ground.under', cubic(r.under)], ['ground.net', cubic(r.over - r.under)], ['measure.area', tx.area(r.area)], ['measure3d.min', metres(r.min)], ['measure3d.max', metres(r.max)], ['measure3d.mean', metres(r.mean)]],
            notes: [t('ground.volume.basis', { n: r.n, step: metres(r.spacing) }), missing(r.missing)] };
        },
        async slopes(g) {
          const gr = await groundUnder(g); const r = await ground.slopes(g.coordinates, gr);
          if (!r) throw new Error(t('ground.err.outside', { name: gr.name }));
          return { ground: gr, rows: [['ground.slope.mean', percent(r.mean)], ['measure3d.steepest', percent(r.max)], ['ground.slope.steep', percent(r.steep * 100)]], notes: [missing(r.missing)], marks: r.where ? [{ geometry: { type: 'Point', coordinates: r.where }, color: theme.tokens().error }] : [] };
        },
      };
      /** One of WORK for the shape measured now. @param {keyof typeof WORK} id */
      async function calculate(id) {
        const g = shape();
        if (!g || s.busy) return;
        const my = ++run; s.busy = id; s.error = ''; s.result = null; lift(); draw();
        try {
          const r = await WORK[id](g);
          if (my !== run) return;
          s.result = Object.assign({ id }, r); show(true);
        } catch (err) { if (my !== run) return; s.error = String((err && err.message) || err); shell.log(s.error, 'error'); }
        s.busy = ''; draw();
      }
      function show(fit) {
        lift(); const hd = host.handle();
        if (!hd || !s.result) return;
        for (const m of s.result.marks || []) { const mk = hd.mark([m.geometry], { color: m.color, width: 4 }); marks.push(mk); if (fit && m.fit && mk.extent) hd.fitExtent(mk.extent, { pad: 0.2, maxZoom: 18 }); }
      }
      async function save() {
        const list = host.measured() || [];
        const name = await ui.dialog.prompt(t('common.name'), { title: t('ground.save'), okLabel: t('common.save'), value: t('ground.save.name', { name: host.name ? host.name() : '' }) });
        if (!name || !name.trim()) return;
        try {
          const meta = await ground.saveLayer(list, name.trim(), [host.origin ? host.origin() : '', s.heights, s.lines].filter(Boolean));
          const msg = t('ground.saved', { name: meta.name });
          shell.log(msg, 'ok');
          ui.toast.show(msg, { kind: 'ok', action: { label: t('ground.open'), onClick: () => { D.require('data/open-in').open({ store: ctx.store, shell: shell }, meta.id); } } });
          await load(); draw();
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }
      const field = (key, id) => { const f = /** @type {any} */ (h('dm-input', { label: t(id), inputmode: 'decimal', ['data-ground-' + key]: '' })); f.value = s[key]; f.addEventListener('input', () => { s[key] = f.value; }); return f; };
      const chooser = (key, id) => { const f = /** @type {any} */ (h('dm-select', { label: t(id), ['data-ground-source']: key })); f.options = lists[key].map((d) => ({ value: d.id, label: d.name })); f.value = s[key]; f.addEventListener('change', () => { s[key] = f.value; }); return f; };
      const button = (id, icon) => basic.button({ label: t('ground.do.' + id), icon, size: 'sm', title: t('ground.do.' + id + '.hint'), loading: s.busy === id, disabled: !!s.busy && s.busy !== id, 'data-ground-do': id, onClick: () => calculate(/** @type {any} */ (id)) });
      function resultEl() {
        const r = s.result;
        if (!r) return null;
        const kv = /** @type {any} */ (h('dm-kv', { 'data-ground-result': r.id }));
        kv.items = r.rows.filter(Boolean).map(([k, value]) => ({ label: t(k), value }));
        const notes = (r.notes || []).concat(r.ground ? [t(r.ground.lowest ? 'ground.basis.lowest' : 'ground.basis', { name: r.ground.name, cell: metres(r.ground.cell) })] : []).filter(Boolean);
        return h('div', { class: 'dm-stack-sm' }, kv, notes.map((x) => h('p', { class: 'dm-help dm-small', text: x })));
      }
      function draw() {
        const g = shape(); const any = (host.measured() || []).length > 0;
        const key = JSON.stringify(g);
        // Another measurement: what the last one said goes.
        if (key !== s.key) { s.key = key; s.result = null; s.error = ''; s.busy = ''; run++; lift(); }
        if (!any) { replace(el, h('p', { class: 'dm-help dm-small', 'data-ground-none': '', text: t('ground.start') })); return; }
        if (!lists) { load().then(draw).catch((err) => { D.log('map-ground', err); }); replace(el, h('p', { class: 'dm-help dm-small', text: t('common.loading') })); return; }
        const line = !!g && g.type === 'LineString'; const has = lists.heights.length > 0;
        replace(el,
          !g ? null : has ? chooser('heights', 'ground.source') : h('p', { class: 'dm-help dm-small', 'data-ground-nosource': '', text: t('ground.nosource') }),
          line && has ? [h('div', { class: 'dm-row-wrap' }, button('profile', 'chart-line')), h('div', { class: 'dm-row-wrap' }, field('eye', 'ground.eye'), field('target', 'ground.target')), h('div', { class: 'dm-row-wrap' }, button('sight', 'eye'))] : null,
          line && lists.lines.length ? [chooser('lines', 'ground.lines'), h('div', { class: 'dm-row-wrap' }, button('route', 'route'))] : null,
          g && !line && has ? [field('level', 'ground.level.field'), h('div', { class: 'dm-row-wrap' }, button('volume', 'box'), button('slopes', 'chart-line'))] : null,
          s.error ? h('p', { class: 'dm-error dm-small', 'data-ground-error': '', text: s.error }) : null,
          resultEl(),
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('ground.save'), icon: 'save', size: 'sm', title: t('ground.save.hint'), 'data-ground-save': '', onClick: save })));
      }
      draw();
      return {
        el, state: s, calculate, save, refresh: draw,
        section: () => ({ id: 'ground', title: t('ground.title'), tip: t('ground.tip'), closed: true, content: el }),
        /** The map was drawn again: the marks went with the old one. */
        mapDrawn() { marks = []; draw(); show(false); },
        destroy() { run++; lift(); },
      };
    }
    return { create };
  });
})();
