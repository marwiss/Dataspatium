// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's key figures in one view (P-431; Instrumentpanel among the model tools in Analysera): the elements by class, the areas, the
 * latest checks, the issues, the control plan, the climate, the cost and the schedule. Nothing is counted anew: every figure is what
 * the tool of its own gives, and a card without a figure says what is missing. The cards are read one by one, so that a slow one does
 * not hold the others. No DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/model-board', ['data/datasets', 'data/model', 'analysis/areas', 'analysis/climate', 'data/issues', 'data/control-plan', 'data/control-due', 'data/ifc-validation', 'data/ruleset-choice', 'platform/turns'], (datasets, model, areas, climate, issues, plan, due, validation, ruleChoice, turns) => {
    /**
     * @typedef {{key: string, value?: number|null, unit?: string, text?: string, label?: string, warn?: boolean}} Line a figure, or a text; `label` where the name is the model's own
     * @typedef {{id: string, lines: Line[], missing?: string, note?: {key: string, values?: any}}} Card the first line is the card's own figure; `missing` why there is none
     */
    const CARDS = ['elements', 'areas', 'checks', 'issues', 'control', 'climate', 'cost', 'time'];
    /** The classes named on the first card; the rest are added up. */
    const CLASSES = 6;
    /** Records of a class; the facts guess a class's capitals, so they are compared without. */
    const countOf = (ds, name) => ((ds.model && ds.model.types) || []).filter((x) => String(x.name).toUpperCase() === name).reduce((n, x) => n + x.count, 0);
    async function bytesOf(id) { const file = await model.original(id); return file ? (file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes)) : null; }
    /** The cards of a model, the same in every country: the climate says which rules it rests on (B-289). */
    const cardsFor = () => CARDS.slice();

    /**
     * The climate of a model by the choices made for its materials: the total and the categories that have one, or what is missing.
     * @param {any} ds @returns {Promise<{total: any, groups: any[], missing?: string, source?: string}>} `source` whose values, and the indicator
     */
    async function climateOf(ds) {
      const from = D.require('analysis/climate-source'); const { basis, db, missing } = await from.current(ds.id); if (!db) return { total: null, groups: [], missing };
      const [choices, settled, data] = await Promise.all([climate.choices(ds.id, basis), climate.settled(ds.id), climate.gather(ds.id)]);
      const declaration = D.require('analysis/climate-declaration');
      const [specific, transport] = await Promise.all([declaration.specificFor(ds.id, data.posts, basis), declaration.transportFor(ds.id, db)]);
      const decided = await turns.through(climate.decideSteps(data, { settled })); const standing = D.require('data/element-standing'); const s = standing.summary(decided.left, decided.elements); const source = [from.shortText(db), s.n ? D.t('standing.head', { n: D.require('ui/i18n').formatNumber(s.n) }) : ''].filter(Boolean).join('. ');
      // The categories, and what counts, are the Swedish declaration's: elsewhere every element counts, by the layer it stands in (B-289).
      const swedish = ruleChoice.ruledBy('climate', 'SE');
      const sums = climate.summarize(await turns.through(climate.computeSteps(decided.posts, { db, choices, specific, transport })), swedish ? 'category' : 'layer');
      if (!swedish) {
        const total = sums.reduce((a, x) => ({ total: a.total + x.total, withResource: a.withResource + x.withResource, posts: a.posts + x.posts }), { total: 0, withResource: 0, posts: 0 });
        return total.withResource ? { total, groups: sums.filter((x) => x.withResource), source } : { total: null, groups: [], missing: 'resources' };
      }
      const total = sums.find((x) => x.group === 'total');
      if (!total || !total.withResource) return { total: null, groups: [], missing: 'resources' };
      return { total, groups: sums.filter((x) => x.group !== 'total' && x.withResource), source };
    }

    /** @type {Record<string, (ds: any) => Promise<Card>|Card>} */
    const READ = {
      elements(ds) {
        const f = ds.model || {}; const list = f.elementTypes || [];
        const rest = list.slice(CLASSES).reduce((n, x) => n + x.count, 0);
        return { id: 'elements', lines: [{ key: 'elements', value: f.elements || 0 }, .../** @type {Line[]} */ (list.slice(0, CLASSES).map((x) => ({ key: 'class', label: x.name, value: x.count }))),
          ...(rest ? [{ key: 'other', value: rest }] : []), { key: 'storeys', value: (f.storeys || []).length }], missing: f.elements ? undefined : 'elements' };
      },
      async areas(ds) {
        const got = await areas.areasOf(ds.id);
        if (!got.rooms.length && !got.storeys.length) return { id: 'areas', lines: [], missing: 'areas' };
        const sum = (f) => got.storeys.reduce((n, s) => n + (f(s) || 0), 0);
        const bta = got.storeys.length && got.storeys.every((s) => s.bta !== null) ? sum((s) => s.bta) : null;
        return { id: 'areas', lines: [{ key: 'nta', value: sum((s) => s.nta), unit: 'm²' }, { key: 'bta', value: bta, unit: 'm²' },
          .../** @type {Line[]} */ (got.categories.map((c) => ({ key: 'category', label: c, value: sum((s) => s.categories[c]), unit: 'm²' }))), { key: 'rooms', value: got.rooms.filter((r) => r.kind !== 'GFA').length }], note: { key: 'areas' } };
      },
      async checks(ds) {
        const got = await validation.results(ds.id); const lines = /** @type {Line[]} */ ([]);
        if (got.schema) lines.push({ key: 'schema', value: got.schema.findings, warn: got.schema.findings > 0 }, { key: 'when', text: String(got.schema.at || '').slice(0, 10) });
        if (got.ids) lines.push({ key: 'ids', value: got.ids.fail, warn: got.ids.fail > 0 }, { key: 'idspass', value: got.ids.pass }, { key: 'when', text: String(got.ids.at || '').slice(0, 10) });
        return { id: 'checks', lines, missing: lines.length ? undefined : 'checks' };
      },
      async issues(ds) {
        const tables = issues.tablesFor(await datasets.list(), ds).filter((x) => x.source.cde.modelId === ds.id);
        if (!tables.length) return { id: 'issues', lines: [], missing: 'issues' };
        const row = (await issues.summary(tables[0].id, [])).rows[0] || [0, 0, 0];
        return { id: 'issues', lines: [{ key: 'open', value: row[1], warn: row[1] > 0 }, { key: 'all', value: row[0] }, { key: 'touched', value: row[2] }], note: { key: 'issues', values: { name: tables[0].name } } };
      },
      async control(ds) {
        const points = (await plan.has(ds.id)) ? (await plan.list(ds.id)).filter((p) => p.status !== 'void') : [];
        if (!points.length) return { id: 'control', lines: [], missing: 'control' };
        const n = (...states) => points.filter((p) => states.includes(p.status)).length; const today = due.today();
        const late = points.filter((p) => due.stateOf(p, today).state === 'overdue').length;
        return { id: 'control', lines: [{ key: 'left', value: n('open') }, { key: 'approved', value: n('done', 'fixed') }, { key: 'deviations', value: n('deviation'), warn: n('deviation') > 0 }, { key: 'overdue', value: late, warn: late > 0 }] };
      },
      async climate(ds) {
        const { total, missing, source } = await climateOf(ds);
        if (missing) return { id: 'climate', lines: [], missing };
        return { id: 'climate', lines: [{ key: ruleChoice.ruledBy('climate', 'SE') ? 'gwp' : 'gwpall', value: total.total / 1000, unit: 't CO₂e' }, { key: 'counted', text: `${total.withResource} / ${total.posts}`, warn: total.withResource < total.posts }, { key: 'values', text: source }, { key: 'rules', text: (ruleChoice.figures('climate').set || {}).name || D.t('rulesets.nothing') }], note: { key: 'climate' } };
      },
      async cost(ds) {
        if (!countOf(ds, 'IFCCOSTITEM')) return { id: 'cost', lines: [], missing: 'cost' };
        const bytes = await bytesOf(ds.id); if (!bytes) return { id: 'cost', lines: [], missing: 'file' };
        const got = await D.ensure(['ai'], () => D.require('data/model-costs').load(bytes));
        // Several schedules are different estimates of one building (a budget, a tender): shown one by one, never added up.
        const lines = got.schedules.map((x) => ({ key: x.name ? 'schedule' : 'cost', label: x.name || undefined, value: x.total, unit: got.currency }));
        const unpriced = Array.from(got.items.values()).filter((x) => (!x.children.length || x.values.length) && x.total === null).length;
        return { id: 'cost', lines: lines.concat(/** @type {any} */ ([{ key: 'items', value: got.items.size }]), unpriced ? /** @type {any} */ ([{ key: 'unpriced', value: unpriced, warn: true }]) : []) };
      },
      async time(ds) {
        if (!countOf(ds, 'IFCTASK')) return { id: 'time', lines: [], missing: 'time' };
        const bytes = await bytesOf(ds.id); if (!bytes) return { id: 'time', lines: [], missing: 'file' };
        const [schedule, got] = await D.ensure(['ai'], async () => { const m = D.require('data/model-schedule'); return [m, await m.load(bytes)]; });
        const tasks = Array.from(got.tasks.values()).filter((k) => !k.children.length); const span = schedule.spanOf(tasks);
        if (!span) return { id: 'time', lines: [{ key: 'tasks', value: tasks.length }], note: { key: 'nodates' } };
        const today = schedule.dayOf(due.today()); const on = tasks.filter((k) => k.start !== null && k.finish !== null && k.start <= today && k.finish >= today).length;
        return { id: 'time', lines: [{ key: 'finish', text: schedule.textOf(span[1]) }, { key: 'start', text: schedule.textOf(span[0]) }, { key: 'tasks', value: tasks.length }, { key: 'ongoing', value: on },
          { key: 'passed', value: tasks.filter((k) => k.finish !== null && k.finish < today).length }] };
      },
    };
    /** One card. @param {any} ds the model's record @param {string} id one of CARDS @returns {Promise<Card>} */
    async function card(ds, id) { return READ[id](ds); }

    /** The cards as a table: a row a figure. @param {Card[]} cards @param {(key: string, p?: any) => string} t */
    function tableOf(cards, t) {
      return { columns: [['omrade', 'text'], ['matt', 'text'], ['varde', 'number'], ['text', 'text'], ['enhet', 'text']].map(([name, type]) => ({ name, type, label: t('board.col.' + name) })),
        rows: cards.flatMap((c) => c.lines.filter((l) => l.text || (l.value !== null && l.value !== undefined)).map((l) => [t('board.card.' + c.id), l.label || t('board.line.' + l.key), l.value === undefined ? null : l.value, l.text || '', l.unit || ''])) };
    }
    return { CARDS, cardsFor, card, climateOf, tableOf };
  });
})();
