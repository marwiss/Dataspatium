// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Every name of IfcOpenShell's that the core and the app's Python ask for is there in the browser's IfcOpenShell, which is another
 * version than the core is tested with: a renamed function would otherwise be missed, or swallowed as a fault of the file, first in the
 * app (P-2765). Needs the Python components (?python=1).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  /** The functions of ifcopenshell.util and ifcopenshell.api that a Python source names. @param {string} source */
  function namesOf(source) {
    const code = source.replace(/"""[\s\S]*?"""/g, '""').replace(/(^|\s)#.*$/gm, '$1'); const found = new Set();
    for (const part of code.split(/^(?=(?: {4})?def )/m)) {
      const alias = new Map();
      for (const m of part.matchAll(/^\s*import (ifcopenshell(?:\.\w+)+) as (\w+)/gm)) alias.set(m[2], m[1]);
      for (const m of part.matchAll(/^\s*from (ifcopenshell(?:\.\w+)*) import (.+)$/gm)) for (const x of m[2].replace(/[()]/g, '').split(',')) { const [n, as] = x.trim().split(' as '); if (n) { found.add(m[1] + '.' + n); alias.set(as || n, m[1] + '.' + n); } }
      for (const m of part.matchAll(/(?<![\w."'])([A-Za-z_]\w*)((?:\.\w+)+)/g)) {
        const at = m[1] === 'ifcopenshell' ? 'ifcopenshell' : alias.get(m[1]); if (!at) continue;
        const whole = at + m[2]; const known = /^ifcopenshell\.(?:util|api)\.\w+\.\w+/.exec(whole); if (known) found.add(known[0]);
      }
    }
    for (const m of source.matchAll(/\bapi\.run\(\s*["'](\w+\.\w+)["']/g)) found.add('ifcopenshell.api.' + m[1]);
    return [...found].filter((x) => /^ifcopenshell\.(?:util|api)\.\w+\.\w+/.test(x)).sort();
  }

  test("core-ifcopenshell: the browser's IfcOpenShell has every name the core and the app's Python use", async (assert) => {
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { bridge, CORE } = D.require('data/python-bridge');
    const names = [...new Set((await Promise.all([D.assets.loadText(CORE.asset), D.assets.loadText('python/dataspatium.py')])).flatMap(namesOf))].sort();
    assert.ok(names.length > 60 && names.includes('ifcopenshell.util.element.get_psets'), 'the names are found: ' + names.length);
    await bridge.start();
    const run = await bridge.run(`
import importlib
lacking = []
for name in ${JSON.stringify(names)}:
    module, _, what = name.rpartition(".")
    try:
        if not hasattr(importlib.import_module(module), what):
            lacking.append(name)
    except ImportError as x:
        lacking.append(name + " (" + str(x) + ")")
print("LACKING", lacking)
`);
    const said = run.entries.map((e) => e.text).join('\n');
    assert.ok(said.includes('LACKING []'), said);
    return names.length + ' names';
  }, 600000);
})();
