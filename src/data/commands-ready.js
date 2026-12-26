// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands that make something ready in one go of a dataset that is there: a model's dashboard (P-2892, viz/model-dashboard), the
 * height along lines with its chart (P-2893, viz/profile), two inspections against each other (P-2894, docgen/finding-compare) and the
 * files a search result points at (P-2895, api/files). Each does what its button does, through the same module, so the net's questions
 * and the keys are the same: a host that only the dataset names is asked for by itself. The posts are in data/command-register.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-ready', ['data/datasets'], (datasets) => {
    const t = (k, p) => D.t(k, p); const MOST = 200;
    const made = (d) => ({ id: d.id, name: d.name, kind: d.kind || 'table', rows: d.rowCount || 0 });

    /** @param {{define: (what: any) => any, dataset: (ref: string) => Promise<any>, modelDataset: (ref: string) => Promise<any>}} own */
    function add({ define, dataset, modelDataset }) {
      define({
        name: 'create_model_dashboard',
        async run(a) {
          const d = await modelDataset(a.dataset); const got = await (await D.ensure(['visualisera'], () => D.require('viz/model-dashboard'))).make(d);
          return { dashboard: got.dash.id, name: got.dash.name, charts: got.dash.items.length, figures: got.dash.figuresId, renewed: got.renewed, without_figures: got.missing, gross_volumes: got.gross };
        },
      });
      define({
        name: 'create_height_profile',
        async run(a) {
          const d = await dataset(a.dataset); const profile = await D.ensure(['bearbeta'], () => D.require('viz/profile')); const lines = await profile.columns(d.id);
          const column = a.column ? lines.find((c) => c.name === a.column) : lines[0]; if (!column) throw new Error(a.column ? t('commands.err.among', { what: a.column, name: d.name, list: lines.map((c) => c.name).join(', ') || '–' }) : t('profile.err.column'));
          if (a.label && !(await datasets.columns(d.id)).some((c) => c.name === a.label)) throw new Error(t('commands.err.among', { what: a.label, name: d.name, list: (await datasets.columns(d.id)).map((c) => c.name).join(', ') }));
          // One yes to the net question holds for the whole profile, as for a press of the button.
          const got = await D.require('platform/consent').during(() => profile.build(d, { column: column.name, label: a.label || undefined, rows: a.rows || 1, step: a.step || 10 }));
          if (!got) throw new Error(t('profile.none')); return { id: got.dataset.id, name: got.dataset.name, chart: got.chart.id, lines: got.lines, points: got.points, with_height: got.found };
        },
      });
      // ---------------------------------------------------------------------------- two inspections
      async function compared(a) {
        const comparing = await D.ensure(['kontrollera'], () => D.require('docgen/finding-compare')); const one = await dataset(a.dataset); const other = await dataset(a.other);
        if (one.id === other.id) throw new Error(t('commands.inspections.same')); return { comparing, got: await comparing.compare(one.id, other.id) };
      }
      define({
        name: 'compare_inspections',
        async run(a) {
          const { got } = await compared(a); const rows = a.change ? got.rows.filter((r) => r.change === a.change) : got.rows; const most = a.limit || MOST;
          const side = (x) => ({ id: x.id, name: x.meta.name, date: x.date || null });
          const said = (f) => (f ? { condition: f.condition || null, priority: f.priority || null, date: f.date || null, title: f.title || null, action: f.action || null, findings: f.count } : null);
          return { earlier: side(got.was), later: side(got.now), counts: got.counts, more: Math.max(0, rows.length - most),
            elements: rows.slice(0, most).map((r) => ({ change: r.change, followed_by: r.how || null, guid: r.guid || null, ifc_class: r.cls || null, name: r.name || null, storey: r.storey || null, earlier: said(r.was), later: said(r.now) })) };
        },
      });
      define({
        name: 'create_inspection_comparison',
        async run(a) {
          const { comparing, got } = await compared(a); if (!got.rows.length) throw new Error(t('commands.inspections.none')); const d = await comparing.save(got);
          return Object.assign(made(d), { counts: got.counts });
        },
      });
      // ---------------------------------------------------------------------------- the files a search result points at
      async function linkedOf(a) {
        const files = await D.ensure(['api'], () => D.require('api/files')); const d = await dataset(a.dataset); const found = await files.of(d);
        if (!found || !found.files.length) throw new Error(t('commands.linked.none', { name: d.name })); return { files, d, found };
      }
      define({
        name: 'list_linked_files',
        async run(a) {
          const { files, d, found } = await linkedOf(a);
          return { dataset: d.name, source: found.connector.name, at_a_time: files.MAX_FILES, more: Math.max(0, found.files.length - 1000), files: found.files.slice(0, 1000).map((f) => ({ name: f.name, address: f.url, readable: f.importable })) };
        },
      });
      define({
        name: 'fetch_linked_files',
        async run(a, ctx = {}) {
          const { files, d, found } = await linkedOf(a); const chosen = /** @type {any[]} */ ([]);
          for (const ref of a.files) {
            const hits = found.files.filter((f) => f.url === ref); const same = hits.length ? hits : found.files.filter((f) => f.name === ref);
            if (same.length !== 1) throw new Error(same.length ? t('commands.linked.which', { name: ref }) : t('commands.err.among', { what: ref, name: d.name, list: found.files.slice(0, 20).map((f) => f.name).join(', ') }));
            if (!same[0].importable) throw new Error(t('commands.linked.unread', { name: ref })); if (!chosen.includes(same[0])) chosen.push(same[0]);
          }
          if (chosen.length > files.MAX_FILES) throw new Error(t('commands.linked.many', { n: files.MAX_FILES }));
          const got = await D.require('platform/consent').during(() => files.fetchAll(found.connector, chosen, { signal: ctx.signal }));
          if (!got.datasets.length) throw new Error(got.errors.join(' ') || t('commands.err.cancelled')); return { datasets: got.datasets.map(made), errors: got.errors };
        },
      });
    }
    return { add };
  });
})();
