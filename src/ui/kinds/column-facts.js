// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The columns of a dataset on its page in Hantera: name, type, label, unit, description, value labels and source, a row each. The
 * label, the unit and the description are written where they stand (H2): a press makes the cell a field, Enter keeps it and goes to
 * the next row. What is kept is the step set_label, as from Bearbeta, so that it is in the history and is taken back with Ångra there.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/column-facts', ['ui/base', 'data/datasets', 'data/kinds'], (base, datasets, kinds) => {
    const { h, t } = base;
    const WRITTEN = ['label', 'unit', 'description'];

    /**
     * @param {any} ctx shell context @param {any} ds @param {any[]} cols its columns @param {() => void} settled called when nothing is written or being kept any longer
     * @returns {{id: string, el: HTMLElement, busy: () => boolean, show: (ds: any, cols: any[]) => void}}
     */
    function create(ctx, ds, cols, settled) {
      const { ui, shell } = ctx; let own = cols; let waits = Promise.resolve(); let kept = 0;
      const table = /** @type {any} */ (h('dm-table', { 'data-column-facts': '' }));
      // The values of a kind worked out from something else are not written by hand.
      table.editable = !kinds.of(ds).computed; table.writes = true; table.showRowNumbers = false;
      const column = (/** @type {string} */ key, /** @type {string} */ label, /** @type {number} */ width) => ({ key, label: t(label), type: 'text', width, readonly: !WRITTEN.includes(key) });
      const columns = [column('name', 'common.name', 160), column('type', 'common.type', 100), column('label', 'param.label', 170), column('unit', 'column.unit', 90), column('description', 'column.description', 220), column('valueLabels', 'column.valuelabels', 240), column('source', 'common.source', 200)];
      const valuesOf = (/** @type {any} */ c) => [c.name, t('type.' + c.type), c.label || c.name, c.unit || null, c.description || null, datasets.valueLabelsText(c.valueLabels) || null, c.sourceName || null];
      const rowProvider = async (/** @type {number} */ start, /** @type {number} */ count) => own.slice(start, start + count).map(valuesOf);
      const busy = () => kept > 0 || !!table.editing;
      const rest = () => { if (!busy()) settled(); };

      async function keep(/** @type {any} */ detail) {
        const name = own[detail.rowIndex].name; const key = detail.column.key;
        try {
          await D.ensure(['recipes']);
          // The other two as they are now: the step writes all three.
          const before = (await datasets.columns(ds.id)).find((/** @type {any} */ c) => c.name === name);
          if (!before) return;
          const value = String(detail.value).trim();
          const params = { column: name, label: before.label || name, unit: before.unit || '', description: before.description || '' };
          params[key] = value || (key === 'label' ? name : '');
          await D.require('data/recipes').apply(ds.id, 'set_label', params);
          own = await datasets.columns(ds.id);
          shell.log(t('columns.fact.saved', { column: name }), 'ok');
        } catch (err) { ui.toast.show(String((err && /** @type {any} */ (err).message) || err), { kind: 'error' }); }
        const row = own.findIndex((/** @type {any} */ c) => c.name === name);
        if (row >= 0) table.setCell(row, detail.colIndex, valuesOf(own[row])[detail.colIndex]);
      }
      table.addEventListener('dm-cell-commit', (/** @type {any} */ e) => { kept++; waits = waits.then(() => keep(e.detail)).finally(() => { kept--; rest(); }); });
      // Left without a change: what waited for the field is drawn now.
      table.addEventListener('focusout', () => setTimeout(rest, 0));
      table.setData({ columns, rowCount: own.length, rowProvider });
      const el = h('div', { class: 'dm-table-wrap' }, table);
      if (table.editable) queueMicrotask(() => table.setNote({ text: t('columns.fact.hint') }));
      return { id: ds.id, el, busy, show: (next, list) => { ds = next; own = list; table.updateData({ columns, rowCount: list.length, rowProvider }); } };
    }
    return { create };
  });
})();
