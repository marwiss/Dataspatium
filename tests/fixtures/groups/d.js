// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** The script of the tests' group tests-d (tests/groups.test.js, loaded ahead on idle time): notes that it ran. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/groups/support').log.push('d');
  D.define('tests/groups/d', () => ({ name: 'd' }));
})();
