// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the tools of Analysera's tabs for documents, graphs, maps and pictures answer, as tables: the panels (ui/analysis) draw them and
 * run_analysis (data/analysis-runs) gives them, so that both have the same rows. Nothing here changes a dataset, except that a
 * graph's layout is kept in it when `save` says so.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/tool-tables', ['ui/i18n', 'data/graph', 'analysis/cypher', 'analysis/graph', 'analysis/text'], (i18n, graph, cypher, measures, textAnalysis) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    const named = (/** @type {string} */ name, /** @type {string} */ type) => ({ name, type, label: t('text.col.' + name) });

    /**
     * A tool of the tab Text. @param {any[][]} rows the paragraphs @param {any} idx analysis/text `indexes` @param {string} tool summary, words, kwic or pairs
     * @param {any} s the form: lang, useStop, extra, minLength, numbers, top, window, term, regex, wholeWord, caseSensitive
     * @returns {Promise<{columns: any[], rows: any[][], note: string, total?: number, error?: string}>}
     */
    async function textTable(rows, idx, tool, s) {
      const base = { textIndex: idx.textIndex, docIndex: idx.docIndex, pageIndex: idx.pageIndex, typeIndex: idx.typeIndex, stopwords: textAnalysis.stopwordsFor(s.lang, s.extra, s.useStop), minLength: s.minLength, numbers: s.numbers, top: s.top };
      const n = (/** @type {number} */ v) => i18n.formatNumber(v);
      if (tool === 'summary') {
        const list = textAnalysis.summary(rows, base);
        return {
          columns: [named('dokument', 'text'), named('sidor', 'integer'), named('stycken', 'integer'), named('rubriker', 'integer'), named('tabellrader', 'integer'), named('ord', 'integer'), named('tecken', 'integer'), named('olika_ord', 'integer'), named('ordvariation', 'number')],
          rows: list.map((d) => [d.document, d.pages, d.paragraphs, d.headings, d.tables, d.words, d.characters, d.distinct, Math.round(d.ttr * 1000) / 1000]),
          note: t('text.summary.note', { documents: n(list.length), paragraphs: n(rows.length), words: n(list.reduce((sum, d) => sum + d.words, 0)) }),
        };
      }
      if (tool === 'words') {
        const r = await textAnalysis.wordFrequencies(rows, base);
        return { columns: [named('ord', 'text'), named('antal', 'integer'), named('andel', 'number'), named('dokument', 'integer')], rows: r.words.map((w) => [w.word, w.count, Math.round(w.share * 100000) / 100000, w.documents]), note: t('text.words.note', { tokens: n(r.tokens), types: n(r.types), shown: n(r.words.length) }) };
      }
      if (tool === 'kwic') {
        const term = s.term.trim(); const r = textAnalysis.kwic(rows, term, { textIndex: idx.textIndex, docIndex: idx.docIndex, pageIndex: idx.pageIndex, regex: s.regex, wholeWord: s.wholeWord, caseSensitive: s.caseSensitive, width: 60, limit: 1000 });
        return { columns: [named('dokument', 'text'), named('sida', 'integer'), named('vanster', 'text'), named('traff', 'text'), named('hoger', 'text'), named('stycke', 'integer')], rows: r.hits.map((x) => [x.document, x.page, x.left, x.match, x.right, x.row]), total: r.total,
          error: r.error ? t('text.kwic.error', { message: s.regex ? D.require('data/regex-syntax').compile(term).error || r.error : r.error }) : undefined, note: r.total > r.hits.length ? t('text.kwic.note.limited', { shown: n(r.hits.length), total: n(r.total) }) : t('text.kwic.note', { total: n(r.total) }) };
      }
      const r = await textAnalysis.cooccurrences(rows, Object.assign({ window: s.window }, base));
      return { columns: [named('ord1', 'text'), named('ord2', 'text'), named('antal', 'integer')], rows: r.pairs.map((p) => [p.a, p.b, p.count]), note: t('text.pairs.note', { paragraphs: n(r.paragraphs), shown: n(r.pairs.length) }) };
    }

    /**
     * A tool of the tab Graf that reads the graph. @param {any} ds @param {string} tool
     * @param {any} s the form: pattern {a, b, type, direction, key, op, value, limit}, iterations, save, from, to, undirected
     * @returns {Promise<any>} {columns, rows, types?, name, note, sql?}, or null for a tool that makes datasets
     */
    async function graphTable(ds, tool, s) {
      if (tool === 'summary') {
        const m = await measures.summary(ds.id);
        const called = new Map((await graph.nodes(ds.id, { ids: m.top.map(([id]) => id) })).map((n) => [n.id, n.name]));
        const rows = [[t('graph.nodes'), i18n.formatNumber(m.nodes)], [t('graph.edges'), i18n.formatNumber(m.edges)], [t('graph.directed'), m.directed ? t('common.yes') : t('common.no')], [t('graph.m.density'), i18n.formatNumber(Math.round(m.density * 1e5) / 1e5)], [t('graph.m.avgdegree'), i18n.formatNumber(Math.round(m.avgDegree * 100) / 100)], [t('graph.m.maxdegree'), i18n.formatNumber(m.maxDegree)], [t('graph.m.isolated'), i18n.formatNumber(m.isolated)], [t('graph.m.selfloops'), i18n.formatNumber(m.selfLoops)], [t('graph.m.components'), i18n.formatNumber(m.components)], [t('graph.m.largest'), i18n.formatNumber(m.largestComponent)]]
          .concat(m.degreeBuckets.map((b) => [t('graph.m.bucket', { from: b.from, to: b.to === Infinity || b.to === null ? '∞' : b.to }), i18n.formatNumber(b.count)]))
          .concat(m.top.map(([id, d], i) => [t('graph.m.top', { n: i + 1 }), `${called.get(id) || id} (${i18n.formatNumber(d)})`]));
        return { columns: ['matt', 'varde'], rows, name: '', note: t('graph.m.note') };
      }
      if (tool === 'degrees') {
        const deg = await measures.degrees(ds.id);
        const names = new Map((await graph.nodes(ds.id)).map((n) => [n.id, [n.name, n.label]]));
        // A graph without labels has no column for them, which would push the figures out of sight.
        const labelled = Array.from(names.values()).some((n) => n[1]);
        const rows = deg.sort((a, b) => b[3] - a[3]).map((r) => { const [name, label] = names.get(r[0]) || ['', '']; return [r[0], name, ...(labelled ? [label] : []), r[1], r[2], r[3]]; });
        return { columns: ['id', 'namn', ...(labelled ? ['etikett'] : []), 'utgrad', 'ingrad', 'grad'], rows, types: { utgrad: 'integer', ingrad: 'integer', grad: 'integer' }, name: t('graph.degrees.dataset', { name: ds.name }), note: t('graph.degrees.note', { n: i18n.formatNumber(rows.length) }) };
      }
      if (tool === 'components') {
        const c = await measures.components(ds.id);
        const names = new Map((await graph.nodes(ds.id)).map((n) => [n.id, n.name]));
        const rows = c.members.sort((a, b) => a[1] - b[1]).map((r) => [r[0], names.get(r[0]) || '', r[1], c.sizes[r[1] - 1] || 0]);
        return { columns: ['id', 'namn', 'komponent', 'storlek'], rows, types: { komponent: 'integer', storlek: 'integer' }, name: t('graph.components.dataset', { name: ds.name }), note: t('graph.components.note', { n: i18n.formatNumber(c.count), largest: i18n.formatNumber(c.sizes[0] || 0) }) };
      }
      if (tool === 'pagerank') {
        const pr = await measures.pagerank(ds.id);
        const names = new Map((await graph.nodes(ds.id)).map((n) => [n.id, n.name]));
        const rows = pr.sort((a, b) => b[1] - a[1]).map((r) => [r[0], names.get(r[0]) || '', Math.round(r[1] * 1e6) / 1e6]);
        return { columns: ['id', 'namn', 'pagerank'], rows, types: { pagerank: 'number' }, name: t('graph.pagerank.dataset', { name: ds.name }), note: t('graph.pagerank.note') };
      }
      if (tool === 'communities') {
        const c = await measures.communities(ds.id);
        const names = new Map((await graph.nodes(ds.id)).map((n) => [n.id, n.name]));
        const rows = c.members.sort((a, b) => a[1] - b[1]).map((r) => [r[0], names.get(r[0]) || '', r[1], c.sizes[r[1] - 1] || 0]);
        return { columns: ['id', 'namn', 'samhalle', 'storlek'], rows, types: { samhalle: 'integer', storlek: 'integer' }, name: t('graph.communities.dataset', { name: ds.name }), note: t('graph.communities.note', { n: i18n.formatNumber(c.count), largest: i18n.formatNumber(c.sizes[0] || 0) }) };
      }
      if (tool === 'centrality') {
        const ce = await measures.centrality(ds.id);
        const names = new Map((await graph.nodes(ds.id)).map((n) => [n.id, n.name]));
        const rows = ce.sort((a, b) => b[2] - a[2]).map((r) => [r[0], names.get(r[0]) || '', Math.round(r[1] * 1e4) / 1e4, Math.round(r[2] * 100) / 100]);
        return { columns: ['id', 'namn', 'narhet', 'mellanliggande'], rows, types: { narhet: 'number', mellanliggande: 'number' }, name: t('graph.centrality.dataset', { name: ds.name }), note: t('graph.centrality.note') };
      }
      if (tool === 'pattern') {
        const pt = s.pattern; const ident = (x) => (/^[A-Za-z_]\w*$/.test(x) ? x : '`' + x + '`');
        const lbl = (l) => (l ? ':' + ident(l) : ''); const rel = pt.type ? ':' + ident(pt.type) : '';
        const arrow = pt.direction === 'in' ? `<-[r${rel}]-` : pt.direction === 'both' ? `-[r${rel}]-` : `-[r${rel}]->`;
        const value = /^-?\d+(\.\d+)?$/.test(String(pt.value).trim()) ? String(pt.value).trim() : JSON.stringify(String(pt.value));
        const where = pt.key ? ` WHERE a.${ident(pt.key)} ${pt.op} ${value}` : '';
        const text = `MATCH (a${lbl(pt.a)})${arrow}(b${lbl(pt.b)})${where} RETURN a.name AS fran, labels(a) AS fran_etikett, type(r) AS relation, b.name AS till, labels(b) AS till_etikett, id(a) AS fran_id, id(b) AS till_id LIMIT ${Math.max(1, Number(pt.limit) || 200)}`;
        const out = await cypher.run(ds.id, text);
        return { columns: out.columns, rows: out.rows, sql: text, name: t('graph.pattern.dataset', { name: ds.name }), note: t('graph.cypher.note', { n: i18n.formatNumber(out.rows.length), limit: i18n.formatNumber(Number(pt.limit) || 200) }) };
      }
      if (tool === 'layout') {
        const positions = await measures.layout(ds.id, { iterations: s.iterations, save: !!s.save });
        return { columns: ['id', 'x', 'y'], rows: positions, types: { x: 'number', y: 'number' }, name: '', note: t('graph.layout.computed', { n: i18n.formatNumber(positions.length) }) };
      }
      if (tool === 'path') {
        const find = async (text) => { const q = String(text || '').trim(); if (!q) throw new Error(t('graph.path.need')); const exact = await graph.nodes(ds.id, { ids: [q], limit: 1 }); if (exact.length) return exact[0]; const hits = await graph.nodes(ds.id, { search: q, limit: 1 }); if (!hits.length) throw new Error(t('graph.path.notfound', { text: q })); return hits[0]; };
        const a = await find(s.from); const b = await find(s.to);
        const r = await measures.shortestPath(ds.id, a.id, b.id, s.undirected);
        if (!r.found) return { columns: ['steg', 'id', 'namn'], rows: [], name: '', note: t('graph.path.none', { from: a.name || a.id, to: b.name || b.id }) };
        const names = new Map((await graph.nodes(ds.id, { ids: r.path })).map((n) => [n.id, n.name]));
        return { columns: ['steg', 'id', 'namn'], rows: r.path.map((id, i) => [i, id, names.get(id) || '']), types: { steg: 'integer' }, name: t('graph.path.dataset', { from: a.name || a.id, to: b.name || b.id }), note: t('graph.path.found', { n: i18n.formatNumber(r.length) }) };
      }
      return null;
    }
    /** The part of a graph with some labels and types; without any, all of them. @param {string} id @param {string[]} labels @param {string[]} types @returns {Promise<{nodes: any[], edges: any[], directed: boolean}>} */
    async function subgraphOf(id, labels, types) {
      const g = await graph.whole(id); const nodes = g.nodes.filter((/** @type {any} */ n) => !labels.length || labels.includes(n.label || '')); const ids = new Set(nodes.map((/** @type {any} */ n) => n.id));
      if (!nodes.length) throw new Error(t('graph.subgraph.empty'));
      return { nodes, edges: g.edges.filter((/** @type {any} */ e) => (!types.length || types.includes(e.type || '')) && ids.has(e.source) && ids.has(e.target)), directed: g.directed };
    }

    /**
     * A tool of the tab Geo. @param {string} id @param {string} tool
     * @param {any} s the form: other (a dataset's id or `boundary:<id>`), mode, valueColumn, countName, radius, op, column, tolerance, cell, interval
     * @param {{onProgress?: (done: number, total: number) => void}} [o] @returns {Promise<any>} {columns, rows, note, truncated, sourceColumns, failed?, matched?, grid?}
     */
    async function geoTable(id, tool, s, o = {}) {
      const geo = D.require('analysis/geo'); const { onProgress } = o; await geo.ensure(); const src = await geo.featuresOfDataset(id); const n = (/** @type {number} */ v) => i18n.formatNumber(v);
      const other = () => (s.other.startsWith('boundary:') ? geo.featuresOfBoundary(s.other.slice('boundary:'.length)) : geo.featuresOfDataset(s.other)); let out;
      if (tool === 'measure') out = await geo.measure(src, { onProgress });
      else if (tool === 'points') out = await geo.pointsInPolygons(src, await other(), { density: true, mode: s.mode, valueColumn: s.valueColumn || null, countName: s.countName, onProgress });
      else if (tool === 'nearest') out = await geo.nearest(src, await other(), { onProgress });
      else if (tool === 'buffer') out = await geo.buffer(src, s.radius, { onProgress });
      else if (tool === 'overlay') out = await geo.overlay(src, await other(), { op: s.op, onProgress });
      else if (tool === 'dissolve') out = await geo.dissolve(src, s.column || null, { onProgress });
      else if (tool === 'terrain') out = await terrainOf(src, s);
      else out = await geo.simplify(src, s.tolerance, { onProgress });
      return Object.assign(out, { sourceColumns: src.columns, truncated: src.truncated, note: out.note || (tool === 'overlay' && !out.rows.length && !out.failed ? t('geo.overlay.none') + ' ' : '') + t('geo.result.note', { rows: n(out.rows.length), features: n(src.features.length) }) + (out.matched !== undefined ? ' · ' + t('geo.points.matched', { n: n(out.matched) }) : '') + (src.truncated ? ' · ' + t('map.truncated', { n: n(geo.MAX_ROWS) }) : '') });
    }
    /**
     * Höjdmodell och höjdkurvor: the terrain model over the dataset's extent (on the person's press, with the key and the consent of
     * Höjd ur markhöjdmodellen), its contours as rows for a map layer, and its picture kept for a raster.
     */
    async function terrainOf(src, o) {
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      const walk = (c) => { if (Array.isArray(c) && typeof c[0] === 'number') { box[0] = Math.min(box[0], c[0]); box[1] = Math.min(box[1], c[1]); box[2] = Math.max(box[2], c[0]); box[3] = Math.max(box[3], c[1]); } else if (Array.isArray(c)) c.forEach(walk); };
      for (const f of src.features) if (f.geometry) walk(f.geometry.coordinates);
      if (!Number.isFinite(box[0])) throw new Error(t('geo.err.nogeometry', { name: src.meta.name }));
      // A margin of a tenth, at least 50 m, so that a point or a line has ground around it.
      const padX = Math.max((box[2] - box[0]) * 0.1, 0.001); const padY = Math.max((box[3] - box[1]) * 0.1, 0.0005);
      const area = [box[0] - padX, box[1] - padY, box[2] + padX, box[3] + padY];
      const heights = await D.ensure(['api'], () => D.require('api/heights'));
      const grid = await heights.grid(area, { cell: o.cell });
      const terrain = D.require('analysis/terrain');
      const r = terrain.range(grid.z);
      if (!r) throw new Error(t('geo.terrain.none'));
      const step = Number(String(o.interval).replace(',', '.')) > 0 ? Number(String(o.interval).replace(',', '.')) : terrain.interval(r.min, r.max);
      const rows = terrain.features(grid, terrain.contours(grid, step)).map((f) => [f.hojd, JSON.stringify(f.geometry)]);
      return { columns: [{ name: 'hojd', type: 'number', label: t('geo.terrain.height') }, { name: 'geometry', type: 'text', label: 'geometry' }], rows, grid, step, range: r,
        note: t('geo.terrain.note', { n: i18n.formatNumber(rows.length), step: i18n.formatNumber(step), min: i18n.formatNumber(Math.round(r.min * 10) / 10), max: i18n.formatNumber(Math.round(r.max * 10) / 10), cell: i18n.formatNumber(grid.cell) }) };
    }

    /** The pictures of a collection by type, camera, year or month. @param {any[][]} rows @param {any} idx analysis/images `indexes` @param {string} by */
    function breakdownTable(rows, idx, by) {
      const sum = D.require('analysis/images').summarize(rows, idx); const list = by === 'type' ? sum.byType : by === 'camera' ? sum.byCamera : by === 'year' ? sum.byYear : sum.byMonth;
      return { columns: [{ name: by === 'type' ? 'typ' : by === 'camera' ? 'kamera' : by === 'year' ? 'ar' : 'manad', type: 'text', label: t('images.by.' + by) }, { name: 'antal', type: 'integer', label: t('images.col.antal') }, { name: 'andel', type: 'number', label: t('images.col.andel') }], rows: list.map((e) => [String(e.value), e.count, Math.round(e.count / Math.max(1, sum.count) * 10000) / 10000]) };
    }
    /** The groups of alike pictures. @param {any[][]} groups analysis/images `groupDuplicates` */
    const duplicateTable = (groups) => ({ columns: [{ name: 'fil', type: 'text', label: t('images.col.fil') }, { name: 'grupp', type: 'integer', label: t('images.col.grupp') }, { name: 'avstand', type: 'integer', label: t('images.col.avstand') }, { name: 'hash', type: 'text', label: t('images.col.hash') }], rows: groups.flatMap((g, gi) => g.map((it) => [it.name, gi + 1, it.distance, it.hash])) });

    return { textTable, graphTable, subgraphOf, geoTable, breakdownTable, duplicateTable };
  });
})();
