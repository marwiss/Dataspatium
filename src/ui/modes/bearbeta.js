// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Mode "Bearbeta": the chosen dataset in its own view and as an editable table (ui/modes/dataset-host). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/modes/bearbeta', ['ui/modes/dataset-host'], (host) => ({ createMode: (ctx) => host.create(ctx, { id: 'bearbeta' }) }));
})();
