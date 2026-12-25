// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The columns of a schedule with buttons (P-1325): each column's name, unit, place and removal, and new ones chosen among what the
 * model's own elements have. It writes the same definition as the JSON field under it (analysis/schedule), so the two say the same.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/schedule-columns', ['ui/base', 'ui/basic', 'data/datasets', 'analysis/schedule'], (base, basic, datasets, schedule) => {
    const { h, t, replace, i18n } = base;
    /** What every element can answer, with the text of its column. */
    const COMMON = [['Name', 'schedule.col.name'], ['Tag', 'schedule.col.number'], ['class', 'schedule.path.class'], ['type.Name', 'schedule.col.type'], ['storey.Name', 'schedule.col.storey'],
      ['room.Name', 'schedule.col.room'], ['material.Name', 'schedule.col.material'], ['classification.Identification', 'schedule.path.code'], ['classification.Name', 'schedule.path.classification'],
      ['system.Name', 'schedule.col.system'], ['run.Size', 'schedule.col.size'], ['run.Length', 'schedule.col.running'], ['line.Name', 'road.place.line'], ['line.Station', 'road.place.station'], ['line.Side', 'road.place.side'], ['line.Offset', 'road.place.offset'], ['line.Height', 'road.place.height'], ['line.Distance', 'road.place.distance'], ['line.From', 'road.place.col.from'], ['line.To', 'road.place.col.to'],
      ['Description', 'schedule.path.description'], ['GlobalId', 'schedule.path.guid']];
    /** The most properties and quantities offered; a model can have thousands. */
    const MOST = 600;
    /** The names of values that are lengths, areas or volumes, the only ones a unit means something for. */
    const MEASURED = /(width|height|length|depth|thickness|area|volume|diameter|perimeter|elevation|radius|offset)/i;

    /** The classes a definition's elements have, in upper case; empty when it does not name them. @param {any} def @returns {string[]} */
    function classesOf(def) {
      const out = [];
      for (const f of Array.isArray(def.applicability) ? def.applicability : []) {
        const name = f && f.entity && f.entity.name;
        if (typeof name === 'string') out.push(name.toUpperCase());
        else if (name && Array.isArray(name.enumeration)) out.push(...name.enumeration.map((/** @type {any} */ x) => String(x).toUpperCase()));
      }
      return out;
    }
    /**
     * What a new column can show: what every element has, and the properties and quantities the schedule's elements have in this model.
     * @param {string} modelId @param {any} def @returns {Promise<Array<{value: string, label: string, name: string, group?: string}>>}
     */
    async function offers(modelId, def) {
      const handle = await datasets.ensureOpen(modelId);
      const classes = classesOf(def);
      const among = classes.length ? ` where id in (select id from data where upper(typ) in (${classes.map(() => '?').join(', ')}))` : '';
      const found = [];
      for (const [table, group] of [['_quantities', 'schedule.path.quantities'], ['_properties', 'schedule.path.properties']]) {
        const res = await handle.engine.exec(`select distinct uppsattning, namn from ${table}${among} order by uppsattning, namn limit ${MOST}`, classes);
        for (const [set, name] of (res[0] || { values: [] }).values) {
          // A set with a point in its name cannot be told from its property in a short path.
          if (!set || !name || String(set).includes('.')) continue;
          const value = `${set}.${name}`;
          if (!found.some((x) => x.value === value)) found.push({ value, label: `${name} (${set})`, name: String(name), group: t(group) });
        }
      }
      return COMMON.map(([value, key]) => ({ value, label: t(key), name: t(key), group: t('schedule.path.common') })).concat(found);
    }
    /**
     * A definition without one of its columns, and without what names it (groups, order, totals). @param {any} def @param {number} at @returns {any}
     */
    function without(def, at) {
      const id = def.columns[at].Identifier;
      const out = Object.assign({}, def, { columns: def.columns.filter((/** @type {any} */ _c, /** @type {number} */ i) => i !== at) });
      const drop = (/** @type {any[]} */ list) => list.filter((x) => String(x).replace(/^-/, '') !== id);
      for (const key of ['groupBy', 'sortBy']) if (Array.isArray(out[key])) { out[key] = drop(out[key]); if (!out[key].length) delete out[key]; }
      if (!out.groupBy) delete out.headings;
      if (out.totals) { out.totals = Object.assign({}, out.totals); delete out.totals[id]; if (!Object.keys(out.totals).length) { delete out.totals; delete out.grandTotal; } }
      return out;
    }

    /**
     * The fields under a heading that folds. @param {{modelId: string, editor: any, open: boolean, onOpen: (open: boolean) => void, changed: (text: string) => void, fail: (err: any) => void}} o
     *   editor: the JSON field, read and written; changed: its new text, to be shown @returns {HTMLElement}
     */
    function create(o) {
      const { editor } = o;
      const read = () => { try { return schedule.compact(editor.value); } catch (_err) { return null; } };
      const summary = h('summary', null); const rows = h('div', { class: 'dm-stack-xs', 'data-schedule-column-list': '' }); const adding = h('div', { class: 'dm-row-wrap' });
      let shown = ''; let offered = ''; let turn = 0;
      /** Writes a changed definition, or says why it cannot be so (a formula that reads a column after it or a column that is gone). @param {any} def */
      function write(def) {
        let text = '';
        try { text = JSON.stringify(schedule.compact(def), null, 2); } catch (err) { o.fail(err); shown = ''; show(); return false; }
        editor.value = text; show(); o.changed(text);
        return true;
      }
      const change = (/** @type {(def: any) => any} */ fn) => { const def = read(); return def ? write(fn(def)) : false; };
      const moved = (/** @type {any} */ def, /** @type {number} */ i, /** @type {number} */ by) => { const columns = def.columns.slice(); const [c] = columns.splice(i, 1); columns.splice(i + by, 0, c); return Object.assign({}, def, { columns }); };
      /** The focus on the same button of the row it now stands in, since the rows are drawn anew. @param {string} what @param {number} i */
      const at = (what, i) => { const list = Array.from(rows.querySelectorAll(`[data-schedule-column-${what}="${i}"] button, [data-schedule-column-remove="${i}"] button`)); const b = list.find((x) => !(/** @type {any} */ (x).disabled)); if (b) /** @type {HTMLElement} */ (b).focus(); };
      /** @param {any} c @param {number} i @param {number} n */
      function row(c, i, n) {
        const name = /** @type {any} */ (h('dm-input', { 'aria-label': t('schedule.column.name', { n: i + 1 }), value: c.Name, inline: '', title: c.Formula ? `= ${c.Formula}` : c.path }));
        name.addEventListener('change', () => { const v = String(name.value).trim(); change((def) => { if (v) def.columns[i].Name = v; return def; }); });
        const unit = c.Unit && !c.Formula || (!c.Formula && MEASURED.test(String(schedule.parsePath(c.path).name || ''))) ? basic.select('', [{ value: '', label: t('schedule.column.unit.none') }].concat(Object.keys(schedule.UNITS).map((u) => ({ value: u, label: u }))), c.Unit || '',
          (/** @type {string} */ v) => change((def) => { if (v) def.columns[i].Unit = v; else delete def.columns[i].Unit; return def; }), { 'aria-label': t('schedule.column.unit', { name: c.Name }) }) : null;
        const button = (/** @type {string} */ key, /** @type {string} */ icon, /** @type {boolean} */ off, /** @type {() => void} */ onClick, /** @type {string} */ what) => basic.button({ label: t(key, { name: c.Name }), icon, 'icon-only': true, size: 'sm', variant: 'ghost', disabled: off, title: t(key, { name: c.Name }), ['data-schedule-column-' + what]: String(i), onClick });
        return h('div', { class: 'dm-row-wrap', 'data-schedule-column': c.Identifier }, name,
          button('schedule.column.up', 'chevron-up', i === 0, () => { change((def) => moved(def, i, -1)); at('up', i - 1); }, 'up'),
          button('schedule.column.down', 'chevron-down', i === n - 1, () => { change((def) => moved(def, i, 1)); at('down', i + 1); }, 'down'),
          button('schedule.column.remove', 'x', n === 1, () => { change((def) => without(def, i)); at('remove', Math.min(i, n - 2)); }, 'remove'), unit);
      }
      async function showOffers(/** @type {any} */ def) {
        const key = JSON.stringify(classesOf(def));
        if (key === offered) return;
        offered = key;
        const my = ++turn;
        const list = await offers(o.modelId, def);
        if (my !== turn) return;
        const pick = /** @type {any} */ (basic.select(t('schedule.column.add'), [/** @type {any} */ ({ value: '', label: t('schedule.column.add.choose') })].concat(list), '', (/** @type {string} */ v) => {
          const item = list.find((x) => x.value === v);
          pick.value = '';
          if (item) change((d) => Object.assign({}, d, { columns: d.columns.concat([{ Name: item.name, path: item.value }]) }));
        }, { 'data-schedule-column-add': '', title: t('schedule.column.add.hint') }));
        replace(adding, pick);
      }
      function show() {
        const def = read();
        el.hidden = !def || !!(def && def.cutting);
        if (!def || def.cutting) return;
        const key = JSON.stringify(def.columns);
        if (key !== shown) {
          shown = key;
          summary.textContent = t('schedule.column.heading', { n: i18n.formatNumber(def.columns.length) });
          replace(rows, def.columns.map((/** @type {any} */ c, /** @type {number} */ i) => row(c, i, def.columns.length)));
        }
        if (el.open) showOffers(def).catch((err) => { offered = ''; D.log('schedule-columns', err); });
      }
      const el = /** @type {any} */ (h('details', { class: 'dm-more', open: o.open, 'data-schedule-columns': '' }, summary, h('div', { class: 'dm-stack-sm' }, rows, adding)));
      el.addEventListener('toggle', () => { o.onOpen(el.open); show(); });
      editor.addEventListener('dm-change', show);
      show();
      return el;
    }
    return { create, offers, without };
  });
})();
