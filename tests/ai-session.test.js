// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of the session that an AI's code has of its own in Python and R, beside the person's (P-3206). Nothing goes to the network. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const said = (/** @type {any} */ out) => out.entries.filter((/** @type {any} */ e) => e.kind === 'stdout').map((/** @type {any} */ e) => e.text).join('').trim();
  const python = async () => { await D.ensure(['engines'], () => null); return new URLSearchParams(location.search).get('python') === '1' || !!(await D.require('engines/python/catalog').cachedRuntime()); };

  test('ai-session: the person\'s R gets the packages its code names while another R runs, and each knows its own worker', async (assert) => {
    const { RBridge } = await D.ensure(['engines'], () => D.require('data/r-bridge')); const [one, two] = [new RBridge(), new RBridge()];
    try {
      await Promise.all([one.start(), two.start()]);
      for (const b of [one, two]) { const out = await b.run('library(gtable)\ncat(class(gtable())[1])'); assert.equal(said(out), 'gtable', JSON.stringify(out.entries)); }
      const workers = [one, two].map((b) => b.engine.worker());
      assert.ok(workers[0] && workers[1] && workers[0] !== workers[1], 'a worker each');
      await two.engine.close(); assert.equal(one.engine.worker(), workers[0]); assert.equal(said(await one.run('library(R6)\ncat("finns")')), 'finns');
    } finally { for (const b of [one, two]) if (b.engine) await b.engine.close(); }
  }, 180000);

  test('ai-session: a question about the internet goes to the Python whose code asked, also when another was started after it', async (assert) => {
    if (!(await python())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { PythonEngine } = D.require('engines/python'); const asked = /** @type {string[]} */ ([]);
    const make = (/** @type {string} */ who) => { const e = new PythonEngine(); e.allowNet = async () => { asked.push(who); return false; }; return e; }; const [one, two] = [make('personens'), make('AI:ns')];
    const fetch = 'from pyodide.http import pyfetch\ntry:\n    await pyfetch("http://127.0.0.1:9/")\nexcept Exception:\n    pass';
    try { await one.start(); await two.start(); await one.run(fetch); await two.run(fetch); await one.run(fetch); } finally { await one.close(); await two.close(); }
    assert.deepEqual(asked, ['personens', 'AI:ns', 'personens']);
    return 'ok';
  }, 300000);
})();
