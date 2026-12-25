// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for Jupyter notebooks (analysis/ipynb): what is read, what is left out and told, that nothing in the file runs, and the way back. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ipynb = D.require('analysis/ipynb');
  const notebooks = D.require('analysis/notebooks');
  const urlImport = D.require('io/url-import');
  const markdown = D.require('docgen/markdown');
  const t = D.t;

  const book = (cells, metadata) => JSON.stringify({ cells, metadata: metadata || { kernelspec: { name: 'python3', language: 'python', display_name: 'Python 3' } }, nbformat: 4, nbformat_minor: 5 });
  const code = (source, outputs = [], metadata = {}) => ({ cell_type: 'code', id: 'a1', metadata, execution_count: 1, source, outputs });
  const shown = (data) => ({ output_type: 'display_data', data, metadata: {} });
  const drawn = (type) => { const c = document.createElement('canvas'); c.width = 12; c.height = 8; c.getContext('2d').fillRect(2, 2, 5, 5); return c.toDataURL(type).split(',')[1]; };
  const DATAFRAME = '<div><style scoped>.dataframe {}</style><table border="1" class="dataframe"><thead><tr><th></th><th>ort</th><th>antal</th><th>kod</th></tr></thead><tbody><tr><th>0</th><td>Umeå</td><td>12.5</td><td>0180</td></tr><tr><th>1</th><td>Luleå</td><td>NaN</td><td>2580</td></tr></tbody></table><p>2 rows</p></div>';

  test('ipynb: text, code, pictures and tables are read, in the language of the kernel, the cell and the magic', async (assert) => {
    const { notebook, left } = await ipynb.read(book([
      { cell_type: 'markdown', metadata: {}, source: ['# Rubrik\n', '\n', 'Text'] },
      code(['x = 1\n', 'x'], [{ output_type: 'stream', name: 'stdout', text: ['a\n', 'b\n'] }, { output_type: 'stream', name: 'stderr', text: 'c\n' }, shown({ 'image/png': drawn('image/png'), 'text/plain': '<Figure>' })]),
      code('df', [{ output_type: 'execute_result', execution_count: 2, metadata: {}, data: { 'text/html': [DATAFRAME], 'text/plain': 'ort' } }]),
      code('1/0', [{ output_type: 'error', ename: 'ZeroDivisionError', evalue: 'division by zero', traceback: ['\u001b[0;31mZeroDivisionError\u001b[0m: division by zero'] }]),
      code('%%R -i df\nsummary(df)'), code('select 1', [], { vscode: { languageId: 'sql' } }), code('plot', [shown({ 'image/jpeg': drawn('image/jpeg') })]),
    ]), 'Min bok.ipynb');
    assert.equal(left, '', 'nothing left out');
    assert.equal(notebook.name, 'Min bok');
    assert.deepEqual(notebook.cells.map((c) => c.type), ['markdown', 'python', 'python', 'python', 'r', 'sql', 'python']);
    assert.equal(notebook.cells[0].source, '# Rubrik\n\nText');
    assert.deepEqual(notebook.cells[1].outputs[0], { kind: 'text', text: 'a\nb\nc' });
    const picture = notebook.cells[1].outputs[1];
    assert.deepEqual([picture.kind, picture.width, picture.height], ['image', 12, 8]);
    const table = notebook.cells[2].outputs[0];
    assert.deepEqual(table.columns, ['', 'ort', 'antal', 'kod']);
    assert.deepEqual(table.rows, [['0', 'Umeå', 12.5, '0180'], ['1', 'Luleå', null, '2580']].map((r) => [Number(r[0])].concat(/** @type {any} */ (r.slice(1)))), 'numbers as numbers, codes as text');
    assert.deepEqual(notebook.cells[3].outputs, [{ kind: 'error', text: 'ZeroDivisionError: division by zero' }], 'without the terminal\'s colours');
    assert.equal(notebook.cells[4].source, 'summary(df)');
    assert.ok(/^data:image\/png;/.test(notebook.cells[6].outputs[0].dataUrl), 'a JPEG becomes a PNG');
    const r = await ipynb.read(book([code('1 %in% 2')], { kernelspec: { name: 'ir', language: 'R', display_name: 'R' } }));
    assert.deepEqual([r.notebook.cells[0].type, r.notebook.cells[0].source, r.notebook.name], ['r', '1 %in% 2', t('nb.imported.name')]);
    return 'ok';
  });

  test('ipynb: what does not come along is counted and told, and code in other languages stays as text', async (assert) => {
    const { notebook, left } = await ipynb.read(book([
      code('%matplotlib inline\nif x:\n    !pip install y\nz = 7 % 2'), code('%%bash\nls ```', [{ output_type: 'stream', name: 'stdout', text: 'fil' }]),
      code('w', [shown({ 'application/vnd.jupyter.widget-view+json': { model_id: 'x' }, 'text/plain': 'IntSlider()' }), shown({ 'image/svg+xml': '<svg onload="globalThis.dmHit=1"/>' })]),
      { cell_type: 'raw', metadata: {}, source: 'rått' }, { cell_type: 'markdown', metadata: {}, source: '![x](attachment:x.png)', attachments: { 'x.png': { 'image/png': 'AAAA' } } }, null,
    ]), 'b.ipynb');
    assert.equal(notebook.cells[0].source, 'pass  # %matplotlib inline\nif x:\n    pass  # !pip install y\nz = 7 % 2', 'the commands are comments, the modulo is not one');
    const blocks = markdown.parse(notebook.cells[1].source).blocks;
    assert.deepEqual(blocks.map((b) => [b.type, b.text, b.language]), [['code', '%%bash\nls ```', 'bash'], ['code', 'fil', '']], 'fenced longer than what is in it');
    assert.deepEqual(notebook.cells[2].outputs, [{ kind: 'text', text: 'IntSlider()' }]);
    for (const [k, n] of [['code', 1], ['magic', 2], ['output', 1], ['picture', 2]]) assert.ok(left.includes(t('nb.ipynb.left.' + k, { n })), k + ': ' + left);
    return left;
  });

  test('ipynb: % and ! within a text, brackets or a line carried on are no commands, and a JPEG says its size before it is decoded', async (assert) => {
    const kept = ['s = """\n%time\n!ls \\"""\n%d\n""" % x', "u = r'''\n!a\n'''", 'v = (7\n  %y)', 'w = 7 \\\n  %y', "z = 'a\\\n%b'"].join('\n');
    const { notebook, left } = await ipynb.read(book([code(kept + "\n# it's\n%time a\n!echo '''\n%%time\n  !ls")]));
    assert.equal(notebook.cells[0].source, kept + "\n# it's\npass  # %time a\npass  # !echo '''\npass  # %%time\n  pass  # !ls");
    assert.ok(left.includes(t('nb.ipynb.left.magic', { n: 4 })), left);
    // The same JPEG, whose header says it is 60000 pixels wide.
    const bytes = Uint8Array.from(atob(drawn('image/jpeg')), (c) => c.charCodeAt(0)); let at = 2;
    while (bytes[at + 1] < 0xc0 || bytes[at + 1] > 0xc2) at += 2 + bytes[at + 2] * 256 + bytes[at + 3];
    assert.deepEqual([bytes[at + 6], bytes[at + 8]], [8, 12]); bytes[at + 7] = 0xea; bytes[at + 8] = 0x60;
    const wide = await ipynb.read(book([code('a', [shown({ 'image/jpeg': btoa(String.fromCharCode(...bytes)), 'text/plain': 'bild' })])]));
    assert.deepEqual(wide.notebook.cells[0].outputs, [{ kind: 'text', text: 'bild' }]); assert.ok(wide.left.includes(t('nb.ipynb.left.picture', { n: 1 })), wide.left);
    return 'ok';
  });

  test('ipynb: nothing in the file runs or is shown as HTML', async (assert) => {
    const hit = () => /** @type {any} */ (globalThis).dmHit;
    const evil = '<img src=x onerror="globalThis.dmHit=1"><script>globalThis.dmHit=1</script>';
    const { notebook } = await ipynb.read(book([
      { cell_type: 'markdown', metadata: {}, source: evil + '\n\n[x](javascript:globalThis.dmHit=1)' },
      code('a', [shown({ 'text/html': `<table><tr><th>k</th></tr><tr><td>${evil}<b>v</b></td></tr></table>` }), shown({ 'text/html': evil, 'text/plain': evil }), shown({ 'image/png': '"><script>' }), shown({ 'application/javascript': 'globalThis.dmHit=1' })]),
    ], { kernelspec: { language: '__proto__' }, language_info: { name: 'python' } }), 'c.ipynb');
    assert.equal(notebook.cells[1].type, 'markdown', 'a language no one knows is text');
    const known = await ipynb.read(book([code('a', [shown({ 'text/html': `<table><tr><th>k</th></tr><tr><td>${evil}<b>v</b></td></tr></table>` }), shown({ 'image/png': '"><script>' })])]));
    assert.ok(known.notebook.cells[0].outputs.every((o) => o.kind === 'table'), 'the broken picture is gone');
    const saved = await notebooks.save(Object.assign({}, known.notebook, { cells: notebook.cells.concat(known.notebook.cells) }));
    const holder = document.createElement('div'); document.body.appendChild(holder);
    try {
      const panel = D.require('ui/analysis/notebook-panel').create({ store: { get: () => ({ datasets: [] }) }, shell: {} }, { notebook: saved, onDeleted() {}, log() {} });
      holder.append(panel.headEl, panel.bodyEl); panel.start();
      await new Promise((r) => setTimeout(r, 100));
      assert.ok(!holder.querySelector('script, img, a[href^="javascript"]'), 'no element of the file\'s HTML');
      panel.destroy();
      assert.ok(!hit(), 'nothing ran');
    } finally { holder.remove(); await notebooks.remove(saved.id); }
    return 'ok';
  });

  test('ipynb: a notebook is exported to Jupyter and comes back the same', async (assert) => {
    const png = 'data:image/png;base64,' + drawn('image/png');
    const nb = { name: 'Fram och åter', cells: [
      Object.assign(notebooks.cell('markdown', '# Hej'), { id: 'c_1' }), Object.assign(notebooks.cell('python', 'print(1)'), { id: 'c_1', outputs: [{ kind: 'text', text: '1' }, { kind: 'image', dataUrl: png, width: 12, height: 8 }] }),
      Object.assign(notebooks.cell('sql', 'select a from data'), { outputs: [{ kind: 'table', columns: ['a', 'b'], rows: [[1, '<b>&'], [2, 'x']] }] }), notebooks.cell('r', 'dm_list()'), notebooks.cell('python', 'x'),
    ] };
    const out = await notebooks.exportNotebook(nb, 'ipynb');
    assert.ok(/\.ipynb$/.test(out.filename), out.filename);
    const file = JSON.parse(await out.blob.text());
    assert.deepEqual([file.nbformat, file.nbformat_minor, file.metadata.kernelspec.name], [4, 5, 'python3']);
    const kernelOf = (types) => JSON.parse(ipynb.write({ name: 'x', cells: types.map((x) => notebooks.cell(x, '1')) })).metadata.kernelspec.name;
    assert.deepEqual([['r', 'r'], ['r', 'r', 'sql'], ['r', 'r', 'python']].map(kernelOf), ['ir', 'python3', 'python3'], 'R\'s kernel only when all the code is R, since it has no magics (G76)');
    assert.equal(new Set(file.cells.map((c) => c.id)).size, 5, 'an id of its own for every cell');
    assert.equal(file.cells[2].source, '%%sql\nselect a from data');
    assert.ok(file.cells[2].outputs[0].data['text/html'].includes('&lt;b&gt;&amp;'), 'escaped');
    const { notebook, left } = await ipynb.read(JSON.stringify(file), 'x.ipynb');
    assert.equal(left, '');
    assert.deepEqual(notebook.cells.map((c) => [c.type, c.source]), nb.cells.map((c) => [c.type, c.source]));
    assert.deepEqual(notebook.cells[1].outputs, nb.cells[1].outputs);
    assert.deepEqual(notebook.cells[2].outputs[0].rows, [[1, '<b>&'], [2, 'x']]);
    const bare = JSON.parse(ipynb.write(nb, { includeCode: false }));
    assert.ok(bare.cells.every((c) => c.cell_type === 'markdown' || c.source === ''), 'without the code when it is not wanted');
    return 'ok';
  });

  test('ipynb: a file is known by its contents, and an old or broken one is refused with what to do', async (assert) => {
    assert.equal(urlImport.configFormat(book([])), 'jupyter');
    const long = new File([book([code('x', [{ output_type: 'stream', name: 'stdout', text: 'y'.repeat(200000) }])])], 'bok.json');
    assert.ok(await urlImport.configText(long), 'by what stands at its end');
    assert.equal(await urlImport.configText(new File(['{"nbformat": 4}'], 'data.csv')), '');
    const res = await urlImport.importConfig(book([code('x')]), 'Hämtad.ipynb');
    try { assert.deepEqual([res.kind, res.record.name, (await notebooks.get(res.record.id)).cells.length], ['notebook', 'Hämtad', 1]); } finally { await notebooks.remove(res.record.id); }
    await assert.throws(() => urlImport.importConfig('{"cells": [', 'trasig.ipynb'), /giltig JSON/);
    await assert.throws(() => ipynb.read(JSON.stringify({ nbformat: 3, worksheets: [] })), /format 3/);
    return 'ok';
  });
  test('ipynb: among several files dropped together, and in a ZIP, a notebook is added as one', async (assert) => {
    const importer = D.require('io/import'); const zip = D.require('platform/storage/zip');
    const csv = new File(['a;b\n1;2\n3;4\n'], 'tal.csv', { type: 'text/csv' });
    const own = new File([JSON.stringify({ format: 'dataspatium-notebook/1', name: 'Egen bok', cells: [] })], 'egen.nb.json');
    const sorted = await importer.sortFiles([csv, new File([book([code('%time x')])], 'jupyter.ipynb'), own]);
    assert.deepEqual(sorted.groups.map((g) => [g.importer, g.files[0].name]).sort(), [['csv', 'tal.csv'], ['own', 'egen.nb.json'], ['own', 'jupyter.ipynb']]);
    assert.equal(sorted.skipped.length, 0);
    const results = await importer.runSorted(sorted.groups);
    const kept = results.filter((r) => r.own); const table = results.find((r) => r.meta);
    try {
      assert.deepEqual(kept.map((r) => [r.own.kind, r.own.record.name]).sort(), [['notebook', 'Egen bok'], ['notebook', 'jupyter']]);
      assert.ok(kept.some((r) => (r.own.record.left || '').includes(t('nb.ipynb.left.magic', { n: 1 }))), 'what was left out goes along');
      assert.ok(table && !results.some((r) => r.error), 'the table beside them is a dataset');
      const packed = await zip.createZip({ 'tal.csv': 'a;b\n1;2\n', 'bok.ipynb': book([]) }, { level: 6 });
      assert.deepEqual((await importer.sortFiles([new File([packed], 'allt.zip')])).groups.map((g) => g.importer).sort(), ['csv', 'own'], 'in a ZIP');
    } finally { for (const r of kept) await notebooks.remove(r.own.record.id); if (table) await D.require('data/datasets').remove(table.meta.id); }
    return 'ok';
  });
  test('ipynb: broken XML and a file that is no dataset are refused in the language of the app', async (assert) => {
    const xml = D.require('io/xml-scan');
    await assert.throws(() => xml.scan('<a>\n<b>\n<', {}), new RegExp(t('import.err.xml.line', { line: 3 }).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    await assert.throws(() => xml.tree('  '), /giltig XML/);
    const engine = new (D.require('engines/sqlite').SqliteEngine)();
    await engine.start(); await engine.open(); await engine.run('create table annat (a)');
    const bytes = await engine.export(); engine.terminate();
    await assert.throws(() => D.require('data/datasets').importBytes(bytes), /tabellen data saknas/);
    return 'ok';
  });
})();
