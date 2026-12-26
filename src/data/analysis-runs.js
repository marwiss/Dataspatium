// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What each analysis of data/check-register does (F819 a): the same modules as the tabs of Analysera (analysis/stats, analysis/tool-tables),
 * with the arguments for the form's choices, and the answer as data. `RUNS[name](ds, args, ctx)` gives {columns, rows, total, summary,
 * facts, untried, notes}, or {absent} when the dataset has nothing to reckon on. No dataset is made or changed here: a result is
 * saved on the tab. What the figures leave out (rows without values, pictures without a thumbnail, shapes that could not be
 * reckoned with) stands in `untried`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/analysis-runs', ['data/datasets', 'analysis/stats', 'analysis/tool-tables', 'analysis/geo-tables', 'data/check-args'], (datasets, stats, tables, geoTables, answers) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p); const need = (/** @type {string} */ name) => D.require(name);
    const left = (/** @type {string} */ why, /** @type {string} */ reason) => ({ why, reason, checks: [] }); const { given, other } = answers;
    /** An answer from a tool's table. @param {any} out {columns, rows, note?, total?} @param {{summary?: string, facts?: any[], untried?: any[], notes?: any[]}} [o] */
    const told = (out, o = {}) => ({ columns: out.columns, rows: out.rows, total: out.total || out.rows.length, summary: o.summary || out.note || '', facts: o.facts || [], untried: (o.untried || []).filter(Boolean), notes: o.notes || [] });

    // ---- statistics ---------------------------------------------------------------------------------------------------
    /** A tool of the tab Statistik, in R. @param {any} ds @param {string} tool @param {any} params @param {string[]} used the columns it reads @param {any} ctx */
    async function statistics(ds, tool, params, used, ctx) {
      const names = new Set((await datasets.columns(ds.id)).map((/** @type {any} */ c) => c.name)); for (const name of used) if (!names.has(name)) throw new Error(t('commands.err.column', { name }));
      const { engine } = await datasets.ensureOpen(ds.id); const q = (/** @type {string} */ c) => `"${c.replace(/"/g, '""')}" is null`; const res = await engine.exec(`select count(*), sum(case when ${used.map(q).join(' or ')} then 1 else 0 end) from data`);
      const [all, bare] = res[0] ? res[0].values[0].map(Number) : [0, 0]; if (!all || all === bare) return { absent: t('commands.check.none.rows') };
      let r; try { r = await stats.run(tool, params, ds, 'r', ctx && ctx.unattended ? { ask: false } : {}); } catch (err) { const x = /** @type {any} */ (err); if (!x || !x.lacking) throw err; return { columns: [], rows: [], untried: [left('package', String(x.message))] }; }
      const facts = Object.entries(r.values || {}).map(([k, v]) => ({ name: k, value: Array.isArray(v) ? v.join(', ') : v }));
      return told(r.table, { summary: `${t('stats.tool.' + tool)}: ${ds.name}`, facts, untried: [bare ? left('rows', t('commands.check.bare', { n: bare })) : null] });
    }

    // ---- text ---------------------------------------------------------------------------------------------------------
    /** A tool of the tab Text. @param {any} ds @param {string} tool @param {any} args */
    async function text(ds, tool, args) {
      const analysis = need('analysis/text'); const MAX = 200000; const columns = await datasets.columns(ds.id); const idx = analysis.indexes(columns); let rows = await datasets.query(ds.id, { limit: MAX }); const cut = rows.length >= MAX;
      if (args.document) { rows = rows.filter((/** @type {any[]} */ r) => String(r[idx.docIndex]) === args.document); if (!rows.length) throw new Error(t('commands.err.missing', { what: t('commands.what.file'), ref: args.document })); }
      const mine = need('ui/i18n').language();
      const out = await tables.textTable(rows, idx, tool, { lang: args.language || (analysis.LANGS.includes(mine) ? mine : 'sv'), useStop: !args.keep_small, extra: args.leave_out || '', minLength: args.shortest || 2, numbers: !!args.numbers, top: args.top || 100, window: args.within || 0, term: args.word || '', regex: !!args.regex, wholeWord: !!args.whole, caseSensitive: !!args.same_case });
      if (out.error) throw new Error(out.error);
      // A page without text says nothing in any of these figures.
      const pages = (Array.isArray(ds.documents) ? ds.documents : []).filter((/** @type {any} */ d) => !args.document || d.name === args.document); const read = new Set(rows.filter((/** @type {any[]} */ r) => String(r[idx.textIndex] || '').trim()).map((/** @type {any[]} */ r) => `${r[idx.docIndex]} ${Number(r[idx.pageIndex]) || 0}`));
      const bare = pages.reduce((/** @type {number} */ n, /** @type {any} */ d) => n + Array.from({ length: Number(d.pages) || 0 }, (_x, i) => i + 1).filter((p) => !read.has(`${d.name} ${p}`)).length, 0);
      return told(out, { untried: [bare ? left('text', t('commands.check.textless', { n: bare })) : null, cut ? left('rows', t('commands.check.cut', { n: MAX })) : null] });
    }

    // ---- graph --------------------------------------------------------------------------------------------------------
    /** A tool of the tab Graf. @param {any} ds @param {string} tool @param {any} [form] */
    const graph = async (ds, tool, form = {}) => told(await tables.graphTable(ds, tool, form));

    // ---- maps ---------------------------------------------------------------------------------------------------------
    /** A tool of the tab Geo; its rows without the geometry, as the tab's table shows them; `whole` has them with it, for a dataset. @param {any} ds @param {string} tool @param {any} [form] */
    async function geo(ds, tool, form = {}) {
      const columns = await datasets.columns(ds.id); if (!need('viz/leaflet').mappable(columns)) return { absent: t('geo.err.nogeometry', { name: ds.name }) };
      const out = await geoTables.geoTable(ds.id, tool, form); const keep = out.columns.map((/** @type {any} */ c, /** @type {number} */ i) => (c.name === 'geometry' ? -1 : i)).filter((/** @type {number} */ i) => i >= 0);
      return Object.assign(told({ columns: keep.map((/** @type {number} */ i) => out.columns[i]), rows: out.rows.map((/** @type {any[]} */ r) => keep.map((/** @type {number} */ i) => r[i])), note: out.note }, { untried: [out.failed ? left('form', t('geo.failed', { n: out.failed })) : null, out.truncated ? left('rows', t('commands.check.cut', { n: need('analysis/geo').MAX_ROWS })) : null] }), { whole: { columns: out.columns, rows: out.rows } });
    }
    /** The dataset's own columns that an argument names. @param {any} ds @param {string|undefined} name */
    async function column(ds, name) { if (name && !(await datasets.columns(ds.id)).some((/** @type {any} */ c) => c.name === name)) throw new Error(t('commands.err.column', { name })); return name || ''; }
    /** Another dataset on the map, or a boundary of the app's. @param {any} ds @param {string} ref */
    async function place(ds, ref) {
      if (ref.startsWith('boundary:')) { const id = ref.slice('boundary:'.length); if (!need('data/boundaries').BASEMAPS.some((/** @type {any} */ b) => b.id === id)) throw new Error(t('commands.err.missing', { what: t('commands.what.dataset'), ref })); return ref; }
      const d = await other(ref, (x) => x.id !== ds.id); if (!need('viz/leaflet').mappable(await datasets.columns(d.id))) throw new Error(t('geo.err.nogeometry', { name: d.name })); return d.id;
    }

    /** @type {Record<string, (ds: any, args: any, ctx: any) => Promise<any>>} */
    const RUNS = {
      trend: (ds, a, ctx) => statistics(ds, 'trend', { period: a.period, value: a.value, fn: a.by || 'mean' }, [a.period, a.value], ctx),
      crosstab: (ds, a, ctx) => statistics(ds, 'crosstab', { row: a.row, column: a.column, percent: a.percent || 'none' }, [a.row, a.column], ctx),
      correlation: (ds, a, ctx) => statistics(ds, 'correlation', { columns: a.columns, method: a.method || 'pearson' }, a.columns, ctx),
      test: async (ds, a, ctx) => {
        const kind = a.kind || 't_two'; const wants = kind === 't_one' ? 'mean' : kind === 't_paired' ? 'second' : 'group'; if (a[wants] === undefined || a[wants] === null) throw new Error(t('commands.check.wants', { name: wants, kind }));
        return statistics(ds, 'test', { test: kind, value: a.value, group: wants === 'group' ? a.group : '', value2: a.second, mu: a.mean }, [a.value].concat(wants === 'mean' ? [] : [a[wants]]), ctx);
      },
      regression: (ds, a, ctx) => statistics(ds, 'regression', { kind: a.kind || 'linear', target: a.target, predictors: a.predictors }, [a.target].concat(a.predictors), ctx),
      tree: (ds, a, ctx) => statistics(ds, 'tree', { kind: a.kind || 'auto', target: a.target, predictors: a.predictors, depth: a.depth || 4 }, [a.target].concat(a.predictors), ctx),
      cluster: (ds, a, ctx) => statistics(ds, 'cluster', { columns: a.columns, k: a.groups || 3, scale: a.scale !== false }, a.columns, ctx),

      text_summary: (ds, a) => text(ds, 'summary', a), words: (ds, a) => text(ds, 'words', a), keyword_in_context: (ds, a) => text(ds, 'kwic', a), word_pairs: (ds, a) => text(ds, 'pairs', a),

      graph_summary: (ds) => graph(ds, 'summary'), degrees: (ds) => graph(ds, 'degrees'), components: (ds) => graph(ds, 'components'), pagerank: (ds) => graph(ds, 'pagerank'), communities: (ds) => graph(ds, 'communities'), centrality: (ds) => graph(ds, 'centrality'),
      shortest_path: (ds, a) => graph(ds, 'path', { from: a.start, to: a.end, undirected: a.both_ways !== false }),
      graph_pattern: (ds, a) => graph(ds, 'pattern', { pattern: { a: a.first || '', b: a.second || '', type: a.relation || '', direction: a.direction || 'out', key: a.property || '', op: a.operator || '=', value: a.value ?? '', limit: a.most || 200 } }),
      graph_layout: (ds, a) => graph(ds, 'layout', { iterations: a.rounds || 60, save: false }),
      async subgraph(ds, a) {
        const g = await tables.subgraphOf(ds.id, a.labels || [], a.types || []); const names = new Map(g.nodes.map((n) => [n.id, n.name || n.id])); const fmt = need('ui/i18n').formatNumber;
        return told({ columns: ['id', 'fran_id', 'fran', 'relation', 'till_id', 'till'], rows: g.edges.map((e) => [e.id, e.source, names.get(e.source), e.type, e.target, names.get(e.target)]) }, { summary: t('graph.subgraph.done', { name: ds.name, nodes: fmt(g.nodes.length), edges: fmt(g.edges.length) }), facts: [{ name: 'nodes', value: g.nodes.length }, { name: 'edges', value: g.edges.length }] });
      },
      async graph_table(ds, a) { const m = need('data/graph'); const part = a.part || 'nodes'; const list = part === 'edges' ? await m.edges(ds.id) : await m.nodes(ds.id); return told(m.toTable(list, part), { summary: ds.name }); },

      async image_overview(ds, a) {
        const m = need('analysis/images'); const idx = m.indexes(await datasets.columns(ds.id)); const rows = await datasets.query(ds.id, { limit: 200000 }); const by = a.by || 'type'; const sum = m.summarize(rows, idx); const out = tables.breakdownTable(rows, idx, by);
        const counted = out.rows.reduce((/** @type {number} */ n, /** @type {any[]} */ r) => n + r[1], 0);
        return told(out, { summary: t('images.breakdown.note', { n: out.rows.length, what: t('images.by.' + by) }), facts: ['count', 'bytes', 'pixels', 'withDate', 'withCamera', 'withPosition', 'first', 'last'].map((k) => ({ name: k, value: sum[k] })), untried: [counted < rows.length ? left('rows', t('commands.check.bare', { n: rows.length - counted })) : null] });
      },
      async image_duplicates(ds, a) {
        const m = need('analysis/images'); const files = need('data/dataset-files'); const idx = m.indexes(await datasets.columns(ds.id)); const rows = await datasets.query(ds.id, { limit: 200000 }); const items = [];
        for (let i = 0; i < rows.length; i++) {
          const name = String(rows[i][idx.fileIndex] || ''); const file = await files.read(ds.id, name, 'thumb').catch(() => null);
          if (file) try { items.push({ name, hash: await m.aHash(new Blob([file.bytes], { type: file.type })) }); } catch (err) { D.log('analysis-runs', err); }
          if (i % 8 === 7) await new Promise((resolve) => setTimeout(resolve, 0));
        }
        if (!items.length) return { absent: t('commands.check.nothumbs') };
        const groups = m.groupDuplicates(items, a.distance ?? 5); return told(tables.duplicateTable(groups), { summary: groups.length ? t('images.dup.note', { groups: groups.length, pictures: groups.reduce((/** @type {number} */ n, /** @type {any[]} */ g) => n + g.length, 0), total: items.length }) : t('images.dup.none'), untried: [items.length < rows.length ? left('picture', t('commands.check.pictures', { n: rows.length - items.length })) : null] });
      },

      measure: (ds) => geo(ds, 'measure'),
      points_in_areas: async (ds, a) => geo(ds, 'points', { other: await place(ds, a.areas), mode: a.each_point ? 'attach' : 'count', valueColumn: await column(ds, a.sum), countName: 'antal_punkter' }),
      nearest: async (ds, a) => geo(ds, 'nearest', { other: await place(ds, a.to) }),
      buffer: (ds, a) => geo(ds, 'buffer', given(a, { radius: 'radius' })),
      overlay: async (ds, a) => geo(ds, 'overlay', { other: await place(ds, a.other), op: a.keep || 'intersect' }),
      dissolve: async (ds, a) => geo(ds, 'dissolve', { column: await column(ds, a.by) }),
      simplify: (ds, a) => geo(ds, 'simplify', given(a, { tolerance: 'tolerance' })),
      terrain_model: (ds, a) => geo(ds, 'terrain', { cell: a.cell || 2, interval: a.interval || '' }),
    };
    return { RUNS, told };
  });
})();
