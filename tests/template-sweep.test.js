// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Every property and quantity set template of IfcOpenShell's library in IFC2X3, IFC4 and IFC4X3_ADD2 through the app and its
 * Pyodide (P-57): each is offered for the class it applies to, and each property is typed as in Ändra's field of its kind
 * (ui/bearbeta/element-edit valueOf), made a step by the write tools, written by the core in a change set and read back into the
 * same fields (inputOf); then changed to another value, and taken off again by name and with its set (P-52). One test a schema, some 6 500 properties in all, and only with the real Pyodide (`?python=1`); the app's
 * own reading of the class and of the measures is tried in the first of them. Everything is made up.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  test('templates: a list typed in one field keeps a lone decimal comma and a text with a comma as one value (P-52)', async (assert) => {
    const edit = await D.ensure(['bearbeta', 'ai'], () => D.require('ui/bearbeta/element-edit')); const list = (item, raw) => { const got = edit.valueOf({ kind: 'list', item }, raw, 'x'); return got.error ? 'error' : got.value.list; };
    assert.deepEqual([list('number', '0,75'), list('number', '1, 2'), list('number', '1,2,3'), list('number', '0,5; 1,2'), list('number', ',5'), list('text', 'A,B')], [[0.75], [1, 2], [1, 2, 3], [0.5, 1.2], [0.5], ['A', 'B']]);
    for (const [item, value] of [['text', ['Trä, målat']], ['text', ['A', 'B, C']], ['number', [0.75]], ['number', [1, 2.5]]]) { const p = { kind: 'list', item }; assert.deepEqual(list(item, edit.inputOf(p, { list: value })), value, 'back as it was: ' + value); }
    const table = { kind: 'table', item: 'number', item2: 'text' }; const value = { defining: [0.5], defined: ['ja, delvis'] }; assert.deepEqual(edit.valueOf(table, edit.inputOf(table, value), 'x').value, value);
    // A range of texts or durations and a complex number, which three of the standard's properties are.
    const span = { kind: 'bounded', item: 'text' }; assert.deepEqual([edit.valueOf(span, { lower: 'P40Y', upper: 'P100Y' }, 'x').value, edit.inputOf(span, { upper: 'P100Y' }).upper], [{ lower: 'P40Y', upper: 'P100Y' }, 'P100Y']);
    assert.ok(edit.valueOf(span, { lower: '', upper: '' }, 'x').error && edit.valueOf({ kind: 'bounded', item: 'number' }, { lower: 'P1Y' }, 'x').error && edit.valueOf({ kind: 'pair' }, '0,5', 'x').error);
    assert.deepEqual([edit.valueOf({ kind: 'pair' }, '0,5; -2', 'x').value, edit.valueOf({ kind: 'pair' }, edit.inputOf({ kind: 'pair' }, [0.5, 2]), 'x').value], [[0.5, -2], [0.5, 2]]);
    assert.deepEqual(edit.valueOf(table, { defining: '0,5', defined: 'öppen' }, 'x').value, { defining: [0.5], defined: ['öppen'] });
    return 'ok';
  });

  for (const schema of ['IFC2X3', 'IFC4', 'IFC4X3_ADD2']) test(`templates: every property and quantity set of ${schema} is offered, typed, written, read back, changed and taken off through the app's Python (P-57, P-52)`, async (assert) => {
    if (!wantReal()) return 'skipped: the sweep runs only with the real Python (?python=1)';
    const { bridge } = D.require('data/python-bridge'); const code = D.require('tests/fixtures/template-sweep');
    const { edit, tools } = await D.ensure(['bearbeta', 'ai'], () => ({ edit: D.require('ui/bearbeta/element-edit'), tools: D.require('ai/write-tools') }));
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const run = async (lines) => {
      const res = await bridge.run(`out = "/tmp/template-sweep.json"\n${lines}`);
      const failed = res.entries.filter((e) => e.kind === 'error');
      assert.deepEqual(failed.map((e) => String(e.text || '').slice(-600)), [], 'Python runs');
      return JSON.parse(new TextDecoder().decode(await bridge.readFile('/tmp/template-sweep.json')));
    };
    const t0 = performance.now();
    const listed = await run(`schema = ${JSON.stringify(schema)}\n${code.LISTED}`);
    assert.deepEqual(listed.unknown, [], 'the schema has a class for each');
    assert.deepEqual(listed.templates.filter((x) => !x.offered && x.properties.length).map((x) => `${x.name} for ${x.ifc_class}`), [], 'Ändra offers each for its class');
    assert.deepEqual(listed.templates.flatMap((x) => x.left_out.map((n) => `${x.name}.${n}`)), [], 'each property has a field');
    const { wrong, asked, steps } = code.made(listed, edit, tools);
    assert.deepEqual(wrong, [], 'the fields and the write tools take them');
    const apply = async (list) => {
      await bridge.engine.writeFile('/tmp/template-steps.json', new TextEncoder().encode(JSON.stringify(list)).buffer);
      return run(`import json\nwith open("/tmp/template-steps.json", encoding="utf-8") as f:\n    steps = json.load(f)\n${code.WRITTEN}`);
    };
    const written = await apply(steps);
    assert.deepEqual(code.differences(asked, written, edit).slice(0, 20), [], 'every value is written and read back in its kind');
    const n = asked.reduce((sum, a) => sum + a.properties.length, 0);
    assert.ok(n > 1800, 'the whole library: ' + n);
    const changed = code.made(listed, edit, tools, true);
    assert.deepEqual(changed.wrong, [], 'and another value of each');
    assert.deepEqual(code.differences(changed.asked, await apply(changed.steps), edit).slice(0, 20), [], 'every value is changed');
    for (const whole of [false, true]) {
      const off = code.removed(asked, tools, whole);
      assert.deepEqual(off.wrong, [], 'the write tools take them off');
      assert.deepEqual(code.leftovers(asked, await apply(off.steps), whole).slice(0, 20), [], whole ? 'the sets are gone' : 'each property goes by its name, the last stays');
    }
    await bridge.run('del model, steps');
    return `${asked.length} sets, ${n} properties in ${Math.round((performance.now() - t0) / 1000)} s, ${written.seconds} s of it writing and reading`;
  }, 600000);
})();
