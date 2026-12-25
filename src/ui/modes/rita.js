// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Mode "Rita" (P-1064): the form of a building model or a drawing is changed here, in 3D and 2D.
 * The same view as Bearbeta's (ui/modes/dataset-host), handed over with its camera and choice, without the table, STEP and the graph.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/modes/rita', ['ui/modes/dataset-host'], (host) => ({ createMode: (ctx) => host.create(ctx, { id: 'rita', draw: true }) }));
})();
