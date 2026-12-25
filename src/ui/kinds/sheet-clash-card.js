// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Texterna på ritbladen in Kontrollera (P-2832): every sheet of the model's drawings drawn and tried for texts and marks in
 * each other's way (viz/sheet-clashes), as a list of checks (ui/kinds/check-list). One sheet is tried as it is drawn (ui/viz/drawing-clashes).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/sheet-clash-card', ['ui/kinds/check-list', 'viz/sheet-clashes'], (checkList, clashes) => {
    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>}} */
    const create = (ctx, ds) => checkList.create(ctx, ds, { name: 'sheet-clashes', key: 'sheetclash', icon: 'list-checks', run: (id) => clashes.run(id), detail: clashes.detailOf, table: clashes.tableOf, summary: clashes.summaryOf });
    return { create };
  });
})();
