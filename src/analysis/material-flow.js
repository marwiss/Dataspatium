// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A rebuilding's materials in five steps (P-2547): what the house has before, what is demolished, what is kept, what is new and what it has
 * after, per material, by weight, by volume or by weight per square metre of gross floor area, and the share that is kept. IFC is the source: the
 * step comes of Status in Pset_*Common as data/element-standing reads it (EXISTING is kept, DEMOLISH demolished, NEW new; before is kept and
 * demolished, after kept and new; a part follows its whole and a door without a status its wall), the material and its quantity of
 * analysis/inventory (IfcMaterial, Qto_*, Pset_MaterialCommon.MassDensity).
 * Nothing is guessed: an element without a status is in none of the steps but in a column of its own, a temporary one in none, and one
 * without the quantity is counted. A step whose elements all lack the quantity has no figure, and one without elements is nought.
 * The share kept is the kept of what was before, of what has a quantity. Pure: no DOM, no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/material-flow', ['analysis/climate', 'ui/i18n'], (climate, i18n) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    const MEASURES = ['mass', 'volume', 'perArea'];
    const STEPS = ['before', 'demolished', 'kept', 'new', 'after'];
    /** The statuses that each step is made of. @type {Record<string, string[]>} */
    const OF = { before: ['EXISTING', 'DEMOLISH'], demolished: ['DEMOLISH'], kept: ['EXISTING'], new: ['NEW'], after: ['EXISTING', 'NEW'], unknown: [''] };
    const finite = (/** @type {any} */ v) => typeof v === 'number' && Number.isFinite(v);
    /** The quantity of a row that a measure is made of. @param {string} measure */
    const kindOf = (measure) => (measure === 'volume' ? 'volume' : 'mass');

    /** The sum of rows, null when there are rows and none has the quantity. @param {any[]} rows @param {'mass'|'volume'} kind */
    function sumOf(rows, kind) { const known = rows.filter((r) => finite(r[kind])); return rows.length && !known.length ? null : known.reduce((a, r) => a + r[kind], 0); }
    /** The part that is kept of what was, 0 to 1; null when nothing was, or no quantity is known. */
    const shareOf = (/** @type {number|null} */ kept, /** @type {number|null} */ before) => (finite(before) && /** @type {number} */ (before) > 0 ? (kept || 0) / /** @type {number} */ (before) : null);

    /**
     * @param {any[]} elements inventory build().elements, with `status` and `hosted` @param {any[]} rows build().rows @param {'mass'|'volume'|'perArea'} [measure] @param {number|null} [area] gross floor area in m², for perArea
     * @returns {{measure: string, materials: any[], total: any, unknown: number[], temporary: number[], unquantified: number[], hosted: number, said: boolean}}
     *   each material {key, label, before, demolished, kept, new, after, unknown, share, lacking}; the element ids of those without a status, temporary, and without the quantity among those that have a step
     */
    function build(elements, rows, measure = 'mass', area = null) {
      const kind = /** @type {'mass'|'volume'} */ (kindOf(measure)); const per = measure === 'perArea' ? (finite(area) && /** @type {number} */ (area) > 0 ? /** @type {number} */ (area) : null) : 1;
      const status = new Map(elements.map((e) => [e.id, e.status || ''])); const statusOf = (/** @type {any} */ r) => status.get(r.id) || '';
      const by = new Map();
      for (const r of rows) {
        if (statusOf(r) === 'TEMPORARY') continue;
        const key = r.hasMaterial ? r.key : ''; const g = by.get(key) || { key, label: r.hasMaterial ? r.label : t('flow.nomaterial'), rows: [] }; g.rows.push(r); by.set(key, g);
      }
      const line = (/** @type {string} */ key, /** @type {string} */ label, /** @type {any[]} */ list) => {
        const out = /** @type {any} */ ({ key, label });
        for (const step of STEPS.concat('unknown')) { const v = sumOf(list.filter((r) => OF[step].includes(statusOf(r))), kind); out[step] = v === null || per === null ? null : v / per; }
        out.was = sumOf(list.filter((r) => OF.before.includes(statusOf(r))), kind); out.share = shareOf(sumOf(list.filter((r) => OF.kept.includes(statusOf(r))), kind), out.was);
        out.lacking = new Set(list.filter((r) => statusOf(r) && !finite(r[kind])).map((r) => r.id)).size; return out;
      };
      const all = Array.from(by.values()); const size = (/** @type {any} */ m) => Math.max(m.before || 0, m.after || 0, m.unknown || 0);
      const materials = all.map((g) => line(g.key, g.label, g.rows)).sort((a, b) => size(b) - size(a) || a.label.localeCompare(b.label, i18n.locale()));
      const alone = elements.filter((e) => !e.hasParts); const ids = (/** @type {(e: any) => boolean} */ f) => alone.filter(f).map((e) => e.id);
      const lacks = new Set(rows.filter((r) => statusOf(r) && statusOf(r) !== 'TEMPORARY' && !finite(r[kind])).map((r) => r.id));
      return { measure, materials, total: line('', t('inventory.fraction.total'), all.flatMap((g) => g.rows)), unknown: ids((e) => !e.status), temporary: ids((e) => e.status === 'TEMPORARY'), unquantified: Array.from(lacks), hosted: ids((e) => !!e.hosted).length, said: alone.some((e) => !!e.status) };
    }

    /** The unit of a measure's figures. @param {string} measure */
    const unitOf = (measure) => (measure === 'volume' ? 'm³' : measure === 'perArea' ? 'kg/m² BTA' : 'kg');
    /** The materials and their sum as a table. @param {any} flow build */
    function table(flow) {
      const unit = unitOf(flow.measure); const digits = flow.measure === 'volume' ? 3 : flow.measure === 'perArea' ? 2 : 1;
      const col = (/** @type {string} */ name, /** @type {string} */ type, /** @type {string} */ label) => ({ name, type, label });
      const step = (/** @type {string} */ k) => `${t('flow.col.' + k)} (${unit})`;
      const row = (/** @type {any} */ m) => [m.label, ...STEPS.map((k) => climate.round(m[k], digits)), m.share === null ? null : climate.round(m.share * 100, 1), climate.round(m.unknown, digits), m.lacking];
      return { columns: [col('material', 'text', t('inventory.col.material')), col('fore', 'number', step('before')), col('rivs', 'number', step('demolished')), col('kvar', 'number', step('kept')), col('nytt', 'number', step('new')), col('efter', 'number', step('after')),
        col('andel_kvar', 'number', t('flow.col.share')), col('okand_status', 'number', step('unknown')), col('utan_mangd', 'integer', t('flow.col.lacking'))], rows: flow.materials.length ? flow.materials.map(row).concat([row(flow.total)]) : [] };
    }
    /** The answer in words, and what it does not hold. @param {any} flow build @param {{area?: {value: number|null, text: string}|null}} [o] @returns {string[]} */
    function words(flow, o = {}) {
      const n = (/** @type {any} */ v, /** @type {number} */ d = 1) => i18n.formatNumber(v, { maximumFractionDigits: d }); const f = flow.total; const out = [];
      if (!flow.said) out.push(t('flow.nostatus'));
      else if (f.share !== null) out.push(t('flow.share', { share: n(f.share * 100), what: t('flow.by.' + kindOf(flow.measure)) }));
      else out.push(t(f.was === 0 ? 'flow.nobefore' : 'flow.beforeunknown'));
      if (flow.measure === 'perArea') out.push(o.area && o.area.value !== null ? t('flow.area', { area: n(o.area.value), from: o.area.text }) : t('flow.noarea'));
      if (flow.unknown.length && flow.said) out.push(t('flow.unknown', { n: n(flow.unknown.length) }));
      if (flow.temporary.length) out.push(t('flow.temporary', { n: n(flow.temporary.length) }));
      if (flow.unquantified.length) out.push(t('flow.unquantified', { n: n(flow.unquantified.length), what: t('flow.by.' + kindOf(flow.measure)) }));
      if (flow.hosted) out.push(t('flow.hosted', { n: n(flow.hosted) }));
      return out;
    }
    return { MEASURES, STEPS, build, table, words, unitOf, shareOf };
  });
})();
