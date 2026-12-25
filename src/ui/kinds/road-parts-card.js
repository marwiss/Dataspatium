// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Vägdelar in Kontrollera (P-1947), shown when the model has a road (IfcRoad): the parts that lack a kind or a design fact of
 * Pset_RoadDesignCriteriaCommon (data/road-parts), and every part with its facts as a table. Only looks: Struktur's *Ändra* writes them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/road-parts-card', ['ui/base', 'ui/kinds/check-list', 'data/road-parts', 'data/road-reading', 'data/ifc-step', 'data/model-structure', 'data/datasets', 'analysis/model-health'], (base, checkList, roadParts, reading, ifcStep, structure, datasets, health) => {
    const { h, t, i18n } = base; const EXAMPLES = 50;
    const fmt = (/** @type {any} */ n, d = 0) => i18n.formatNumber(Number(n) || 0, { maximumFractionDigits: d });
    const offered = (/** @type {any} */ ds) => !!(ds && ds.model && (ds.model.facilities || []).some((/** @type {any} */ x) => x && /^IfcRoad(Part)?$/i.test(x.type)));
    /** @param {string} id a model's @returns {Promise<any>} analysis/model-health's form with `asked`, how many are asked for facts, and `parts` */
    async function run(id) {
      const t0 = performance.now(); const ds = await datasets.get(id); const src = await reading.sourceOf(id); const got = roadParts.missingOf((await ifcStep.details('roadparts', src.key, src.bytes)).parts);
      const checks = Object.fromEntries(Object.entries(got.checks).map(([k, list]) => [k, { count: list.length, ids: list.map((x) => x.id), examples: list.slice(0, EXAMPLES), level: k === 'V01' || k === 'V02' ? undefined : 'info' }]));
      const r = health.resultOf({ checks }, { datasetId: id, name: ds ? ds.name : '', seconds: Math.round((performance.now() - t0) / 100) / 10 }, roadParts.CHECKS);
      // With no part that carries traffic there is nothing to ask for facts.
      if (!got.asked.length) for (const c of r.checks) if (c.id !== 'V01') c.status = 'unread';
      return Object.assign(r, { asked: got.asked.length, parts: got.parts.map((/** @type {any} */ x) => ({ name: x.name, cls: x.cls, kind: x.kind, facts: x.facts, unit: (x.from.DesignSpeed || x).speedUnit, elements: x.elements.length })) });
    }
    const label = (/** @type {any} */ f) => t('road.part.' + f.name) + (f.unit ? ` (${f.unit})` : '');
    /** The facts as columns; a speed whose unit the file does not name stands in one of its own, as the number it is. @param {any} r */
    function factsOf(r) {
      const bare = r.parts.filter((/** @type {any} */ x) => x.unit === null && x.facts.DesignSpeed !== ''); const known = r.parts.some((/** @type {any} */ x) => x.unit !== null && x.facts.DesignSpeed !== '');
      return roadParts.FIELDS.flatMap((f) => (f.name !== 'DesignSpeed' || !bare.length ? [{ f, of: () => true }]
        : (known ? [{ f, of: (/** @type {any} */ x) => x.unit !== null }] : []).concat([{ f: roadParts.fieldsFor(null).find((x) => x.name === f.name), of: (/** @type {any} */ x) => x.unit === null }])));
    }
    /** Every road and part as a row. @param {any} r run's */
    const tableOf = (r) => ({ columns: [{ name: t('road.parts.col.name'), type: 'text' }, { name: t('road.parts.col.class'), type: 'text' }, { name: t('road.parts.col.kind'), type: 'text' }, { name: t('road.parts.col.elements'), type: 'number' }].concat(factsOf(r).map(({ f }) => ({ name: label(f), type: f.by ? 'number' : 'text' }))),
      rows: r.parts.map((/** @type {any} */ x) => [x.name, x.cls, x.kind && x.kind !== 'NOTDEFINED' ? structure.kindWords(x.cls, x.kind) || x.kind : '', x.elements].concat(factsOf(r).map(({ f, of }) => { const v = of(x) ? x.facts[f.name] : ''; return v === '' ? null : f.by ? Number(v) : v; }))) });

    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>}|null} null without a road in the model */
    function create(ctx, ds) {
      if (!offered(ds)) return null; const { ui, store, shell } = ctx;
      async function table(/** @type {any} */ r) {
        const name = await ui.dialog.prompt(t('text.dataset.name'), { title: t('text.create.dataset'), value: `${ds.name}: ${t('road.parts.title')}` }); if (!name) return;
        try {
          const made = tableOf(r); const meta = await datasets.create({ name, columns: made.columns, rows: made.rows, source: { kind: 'derived', from: ds.id }, description: t('road.parts.table.about') });
          const msg = t('text.dataset.created', { name: meta.name, rows: fmt(meta.rowCount) }); shell.log(msg, 'ok');
          ui.toast.show(msg, { kind: 'ok', action: { label: t('import.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, meta.id); } } });
        } catch (err) { D.require('ui/overlays').failed(shell, err); }
      }
      const note = (/** @type {any} */ r) => h('div', { class: 'dm-stack-xs' }, r.asked ? null : h('p', { class: 'dm-small', 'data-road-parts-none': '', text: t('road.parts.none') }),
        h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('road.parts.table'), icon: 'table', size: 'sm', title: t('road.parts.table.hint'), 'data-road-parts-table': '', onClick: () => table(r) })), h('p', { class: 'dm-help dm-xs', text: t('road.parts.judge') }));
      return checkList.create(ctx, ds, { name: 'road-parts', key: 'road.parts', icon: 'route', run, detail: () => '', summary: (/** @type {any} */ r) => t('road.parts.summary', { n: r.parts.length, asked: fmt(r.asked), s: fmt(r.seconds, 1) }), note });
    }
    return { create, run, tableOf };
  });
})();
