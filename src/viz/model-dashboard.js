// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A ready dashboard for an IFC model (P-431), offered in Visualisera: the elements by class and by storey, drawn straight from the
 * model's table, and the areas, the volumes, the findings and the climate, drawn from a table of figures that is read once from what
 * the app's own tools give (analysis/areas, the model's quantities, analysis/model-board). A figure the model does not have gets no
 * chart, and the answer names what is missing. Made again for the same model, the figures are read anew and the person's own order,
 * widths and charts stay; only a part that has got its first figures since is added.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-dashboard', ['data/datasets', 'data/kinds', 'viz/charts', 'viz/dashboards', 'viz/vega-builder', 'analysis/areas', 'analysis/element-quantities'], (datasets, kinds, charts, dashboards, builder, areas, quantities) => {
    const t = (key, params) => D.t(key, params);
    /** The parts with figures of their own, in the order they are shown after the elements. */
    const PARTS = ['nta', 'bta', 'volumes', 'findings', 'climate'];
    /** The figures' columns, named apart from the model's, so that a click on a class or a storey narrows only the element charts. */
    const COLUMNS = [['del', 'text'], ['rubrik', 'text'], ['varde', 'number'], ['enhet', 'text']];
    const UNIT = { nta: 'm²', bta: 'm²', volumes: 'm³', findings: '', climate: 't CO₂e' };
    const AXIS = { nta: 'storey', bta: 'storey', volumes: 'class', findings: 'finding', climate: 'category' };
    const round = (v) => Math.round(v * 100) / 100;
    /** Whether a dataset can have the dashboard: an IFC model with elements. @param {any} ds */
    const fits = (ds) => !!(ds && ds.kind === 'model' && ds.model && !kinds.isDxf(ds) && ds.model.elements && !ds.trashed);

    /** Each element's net volume; empty for one with openings that the file has only a gross one of (P-1516). */
    const VOLUMES = `with ${quantities.pickedOf("namn in ('NetVolume', 'GrossVolume') and ")} select d.typ, p.volym, p.id, p.bara_volym and p.volym is not null from data d join picked p on p.id = d.id
      where (p.volym > 0 or p.bara_volym) and d.typ not in ('IfcSpace', 'IfcOpeningElement', 'IfcSite', 'IfcBuilding', 'IfcBuildingStorey')`;

    /**
     * The figures of a model by part; a part without figures is an empty list. @param {any} ds
     * @param {{gross?: number, climate?: string}} [said] gets how many volumes are the file's gross ones, of elements without openings (P-1543), and whose climate values
     * @returns {Promise<Record<string, Array<[string, number]>>>}
     */
    async function figures(ds, said = {}) {
      const out = /** @type {Record<string, Array<[string, number]>>} */ (Object.fromEntries(PARTS.map((p) => [p, []])));
      const quiet = async (fn) => { try { await fn(); } catch (err) { D.log('model-dashboard', err); } };
      await quiet(async () => {
        const got = await areas.areasOf(ds.id);
        for (const s of got.storeys) {
          if (s.nta > 0) out.nta.push([s.name || '–', round(s.nta)]);
          if (s.bta > 0) out.bta.push([s.name || '–', round(s.bta)]);
        }
      });
      await quiet(async () => {
        const { engine } = await datasets.ensureOpen(ds.id);
        const r = await engine.exec(VOLUMES);
        const rows = r[0] ? r[0].values : []; const sums = new Map(); said.gross = rows.filter((x) => x[3]).length;
        // Those with only a gross volume are measured, their openings cut.
        const net = await quantities.some(ds.id, rows.filter((x) => x[1] === null).map((x) => Number(x[2]))).catch((err) => { D.log('model-dashboard', err); return new Map(); });
        for (const [name, v, no] of rows) { const st = net.get(Number(no)); const own = v === null ? (st ? st.volume : 0) : Number(v); if (own) sums.set(String(name), (sums.get(String(name)) || 0) + own); }
        out.volumes.push(...Array.from(sums, ([name, v]) => /** @type {[string, number]} */ ([name, round(v)])).sort((a, b) => b[1] - a[1]));
      });
      await D.ensure(['analysera'], async () => {
        const board = D.require('analysis/model-board');
        await quiet(async () => {
          for (const id of ['checks', 'issues', 'control']) {
            const card = await board.card(ds, id);
            for (const l of card.lines) if (['schema', 'ids', 'open', 'deviations', 'overdue'].includes(l.key) && Number.isFinite(l.value)) out.findings.push([t('modeldash.finding.' + l.key), Number(l.value)]);
          }
        });
        if (board.cardsFor().includes('climate')) await quiet(async () => { const got = await board.climateOf(ds, { read: true }); said.climate = got.source; for (const g of got.groups) if (g.total) out.climate.push([g.label, round(g.total / 1000)]); });
      });
      return out;
    }

    /** Bars of a column: the count, or the sum of a value. */
    function bars(ds, name, x, y, more) {
      const columns = [x].concat(y ? [y] : []);
      const chart = charts.create('vega', ds, name);
      const state = builder.defaultState('bar', columns);
      state.x = builder.channel(x, { title: more.title });
      state.y = y ? builder.channel(y, { aggregate: 'sum', title: more.unit || t('modeldash.count') }) : { field: null, aggregate: 'count', type: 'quantitative', bin: false, timeUnit: '', sort: '', title: t('modeldash.count'), format: '' };
      state.color = null;
      if (more.filter) state.filters = [].concat(more.filter);
      chart.vega.type = 'bar'; chart.vega.state = state;
      // Named, the table keeps a click on its bars from narrowing the charts of the elements.
      if (y) chart.vega.table = 'data';
      return chart;
    }

    /**
     * The dashboard of a model, made or renewed.
     * @param {any} ds the model @returns {Promise<{dash: any, missing: string[], gross: number, renewed: boolean}>} missing: the parts without figures; gross: figures' `said`
     */
    async function make(ds) {
      if (!fits(ds)) throw new Error(t('modeldash.err.model'));
      const said = /** @type {{gross?: number, climate?: string}} */ ({}); const got = await figures(ds, said);
      const rows = PARTS.flatMap((p) => got[p].map(([name, v]) => [p, name, v, UNIT[p]]));
      const columns = COLUMNS.map(([name, type]) => ({ name, type, label: t('modeldash.col.' + name) }));
      const source = { kind: 'derived', from: ds.id, connectorName: ds.name, tool: 'model-dashboard' };
      const old = (await dashboards.list()).find((d) => d.modelId === ds.id) || null;
      let table = old && old.figuresId ? await datasets.get(old.figuresId).catch(() => null) : null;
      if (table && !table.trashed) { await datasets.rebuild(table.id, { columns, rows, source }); await datasets.save(table.id); table = await datasets.get(table.id); } else table = null;
      const fresh = !table;
      if (!table) table = await datasets.create({ name: t('modeldash.figures.name', { name: ds.name }), columns, rows, description: t('modeldash.figures.description'), source });
      const dash = old || Object.assign(dashboards.create(t('modeldash.name', { name: ds.name })), { modelId: ds.id, parts: [] });
      dash.figuresId = table.id;
      dash.description = t('modeldash.description', { date: D.require('ui/i18n').formatDate() }) + (said.gross ? ' ' + t('modeldash.gross', { n: D.require('ui/i18n').formatNumber(said.gross) }) : '') + (got.climate.length && said.climate ? ' ' + t('modeldash.values', { source: said.climate }) : '');
      // A new table of figures needs charts of its own: those of the one that is gone are left out.
      const done = new Set((dash.parts || []).filter((p) => !fresh || !PARTS.includes(p)));
      if (fresh && old) { const keep = []; for (const it of old.items) { const c = await charts.get(it.chartId); if (c && !(c.modelDash && PARTS.includes(c.modelDash))) keep.push(it); } dash.items = keep; }
      const add = async (part, chart) => { chart.modelDash = part; const saved = await charts.save(chart); dash.items = dash.items.concat({ chartId: saved.id, span: 1 }); done.add(part); };
      // Rooms, storeys, the building and the site are places and no building parts (P-2987); a dashboard made before gets that too, where the person has set no condition.
      const PART = { field: 'kategori', op: '=', value: 'byggdel' };
      if (old) for (const it of dash.items) { const c = await charts.get(it.chartId); const state = c && c.modelDash === 'classes' && c.vega && c.vega.state; if (state && !(state.filters || []).length) { state.filters = [PART]; await charts.save(c); } }
      const own = await datasets.columns(ds.id); const col = (list, name) => list.find((c) => c.name === name);
      if (!done.has('classes')) await add('classes', bars(ds, t('modeldash.classes'), col(own, 'typ'), null, { title: t('modeldash.axis.class'), filter: PART }));
      if (!done.has('storeys')) await add('storeys', bars(ds, t('modeldash.storeys'), col(own, 'vaning'), null, { title: t('modeldash.axis.storey'), filter: [{ field: 'vaning', op: 'notempty' }, PART] }));
      const cols = await datasets.columns(table.id);
      for (const p of PARTS) if (got[p].length && !done.has(p)) await add(p, bars(table, t('modeldash.' + p), col(cols, 'rubrik'), col(cols, 'varde'), { title: t('modeldash.axis.' + AXIS[p]), unit: UNIT[p], filter: { field: 'del', op: '=', value: p } }));
      dash.parts = Array.from(done);
      return { dash: await dashboards.save(dash), missing: PARTS.filter((p) => !got[p].length), gross: said.gross || 0, renewed: !!old };
    }
    return { PARTS, fits, figures, make };
  });
})();
