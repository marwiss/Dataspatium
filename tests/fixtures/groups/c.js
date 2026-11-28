// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** The script of the tests' group tests-c (tests/groups.test.js, whenLoaded): notes that it ran. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/groups/support').log.push('c');
  D.define('tests/groups/c', () => ({ name: 'c' }));
})();
