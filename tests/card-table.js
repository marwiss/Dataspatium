// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Presses a card's button for its result as a dataset (ui/kinds/check-list `saveTable`, which every card in Kontrollera uses) and
 * tries what was made: the name offered, the source, the columns and that each value is of its column's type.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/card-table', [], () => {
    /**
     * @param {any} assert @param {any} shell @param {() => void} press the card's button @param {any} ds the card's model
     * @param {{name: string, title: string, rows: number, columns: number, about?: string, beside?: boolean}} o `name`: given to the dataset, `title`: what the card offers after the
     *   model's name, `about`: a part of the description @returns {Promise<any>} the dataset's record, with its rows as `values`
     */
    async function save(assert, shell, press, ds, o) {
      const datasets = D.require('data/datasets'); const dialog = shell.ctx.ui.dialog; const asked = dialog.prompt; let offered = ''; let made = /** @type {any} */ (null);
      dialog.prompt = async (/** @type {string} */ _text, /** @type {any} */ x) => { offered = x.value; return o.name; };
      try {
        press();
        for (const end = Date.now() + 10000; !made; await new Promise((r) => setTimeout(r, 30))) { made = (await datasets.list()).find((/** @type {any} */ x) => x.name === o.name); if (!made && Date.now() > end) throw new Error('no table from the card: ' + o.name); }
      } finally { dialog.prompt = asked; }
      const full = await datasets.get(made.id); const values = await datasets.query(made.id);
      assert.deepEqual([offered, full.source, values.length, full.columns.length], [`${ds.name}: ${o.title}`, o.beside ? { kind: 'derived', beside: true } : { kind: 'derived', from: ds.id }, o.rows, o.columns], o.name);
      assert.ok(full.description && !/undefined|NaN|\{|[a-z]+\.[a-z]+\.[a-z]+/.test(full.description) && (!o.about || full.description.includes(o.about)), full.description);
      for (const [i, c] of full.columns.entries()) for (const x of values) assert.ok(x[i] === null || typeof x[i] === (/^text$/i.test(c.type) ? 'string' : 'number'), `${o.name}: ${c.name} is ${c.type}, not ${typeof x[i]}`);
      return Object.assign({}, full, { values });
    }
    return { save };
  });
})();
