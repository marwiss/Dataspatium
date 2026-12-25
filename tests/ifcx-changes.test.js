// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for changes sent to a layer of an IFC5 model and for its versions (data/ifcx-store addChange, version, receipts, P-854). The
 * cases of the shared facit are sent as JSON texts; after each the graph is what the words that hold make it, the same as when the
 * version is worked out by itself, and a refused change leaves nothing behind. No test reaches the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const store = () => D.ensure(['ifcx'], () => D.require('data/ifcx-store'));
  const importer = () => D.ensure(['ifcx'], () => D.require('io/importers/ifcx-graph'));
  const facit = D.require('tests/fixtures/ifcx-change-facit');
  const created = [];
  const HEADER = { ifcxVersion: 'ifcx_alpha', dataVersion: '1', timestamp: '2026-12-23T10:02:00Z' };
  const file = (layer) => new File([JSON.stringify({ header: Object.assign({ id: layer.id, author: 'u-1' }, HEADER), data: layer.data })], layer.id + '.ifcx');
  async function house(name, layers = facit.LAYERS) {
    const join = await D.ensure(['import'], () => D.require('io/importers/ifcx-layers'));
    const files = layers.map(file);
    const meta = await (await importer()).importFile(files.length > 1 ? join.join(files) : files[0], {}, name);
    created.push(meta.id);
    return meta.id;
  }
  /** A change as a program sends it. `data` may be JSON already, for how its numbers are written. */
  async function textOf(s, id, step) {
    const all = await s.receipts(id); const base = all[step.base - 1];
    const doc = { form: step.form || 'dataregium-ifcx-change/1', layer: step.layer, base: { version: step.base, chain: step.chain || base.chain }, ifcx: { header: Object.assign({}, HEADER, { id: 'andring', author: step.author || 'u-12' }, step.time ? { timestamp: step.time } : {}), imports: [], schemas: {}, data: typeof step.data === 'string' ? '@DATA' : step.data }, withdraw: step.withdraw };
    return JSON.stringify(Object.assign(doc, step.more)).replace('"@DATA"', () => String(step.data));
  }
  const plain = (v) => (Array.isArray(v) ? '[' + v.map(plain).join() + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + plain(v[k])).join() + '}' : JSON.stringify(v));
  /** The graph that is kept, and that of a version, as lists that can be compared. */
  async function kept(id) {
    const { engine } = await datasets.ensureOpen(id); const all = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
    return { nodes: await all('select id, etikett, namn, egenskaper from data'), edges: await all('select id, kalla, mal, typ, egenskaper from _edges') };
  }
  async function taken(model) {
    try { const nodes = []; const edges = []; await model.rows('nodes', (part) => { nodes.push(...part); }); await model.rows('edges', (part) => { edges.push(...part); }); return { nodes, edges }; } finally { model.close(); }
  }
  const asText = (g) => [g.nodes.map(([id, label, name, props]) => plain([id, label, name, JSON.parse(props || '{}')])).sort(), g.edges.map(([, from, to, type, props]) => plain([from, to, type, JSON.parse(props)])).sort()];

  test('ifcx changes: the cases of the facit are taken in, or refused with why', async (assert) => {
    const s = await store();
    for (const c of facit.CASES) {
      const id = await house(c.name); const texts = [];
      for (const [i, step] of c.steps.entries()) {
        const what = `${c.name}, step ${i + 1}`;
        const text = step.repeat === undefined ? await textOf(s, id, step) : texts[step.repeat]; texts.push(text);
        const before = asText(await kept(id)); const versions = (await s.receipts(id)).length;
        let got; let err = null;
        try { got = await s.addChange(id, text); } catch (e) { err = e; }
        const x = step.expect;
        if (x.code) {
          assert.equal(err && err.code, x.code, `${what}: ${err ? err.message : 'taken in as version ' + got.version}`);
          assert.ok(!/ifcxgraph\./.test(err.message) || D.t('common.cancel') !== 'Avbryt', 'said in words: ' + err.message);
          if (x.field) assert.equal(err.field, x.field, what);
          if (x.conflicts) assert.deepEqual(err.conflicts.map((k) => plain([k.reason, k.path, k.part, k.name, k.base, k.theirs, k.ours, k.version])).sort(), x.conflicts.map(plain).sort(), what);
          assert.deepEqual(asText(await kept(id)), before, what + ': nothing changed');
          assert.equal((await s.receipts(id)).length, versions, what + ': no version of it');
        } else {
          if (err) throw new Error(`${what}: ${err.message} ${JSON.stringify(err.conflicts || '')}`);
          assert.deepEqual([got.version, got.merged, got.repeated], [x.version, !!x.merged, !!x.repeated], what);
          assert.deepEqual(asText(await kept(id)), asText(await taken(await s.version(id, (await s.receipts(id)).length))), what + ': the version worked out by itself');
        }
      }
      const g = await kept(id);
      for (const [path, said] of Object.entries(c.after || {})) {
        const node = g.nodes.find((n) => n[0] === path); const props = JSON.parse((node && node[3]) || '{}');
        for (const [name, value] of Object.entries(said)) assert.deepEqual(props[name] === undefined ? null : props[name], value, `${c.name}: ${path} ${name}`);
      }
      for (const [path, parents] of Object.entries(c.parents || {})) assert.deepEqual(g.edges.filter((e) => e[3] === 'CHILD' && e[2] === path).map((e) => e[1]), parents, `${c.name}: whose ${path} is`);
    }
    return facit.CASES.length + ' cases';
  }, 120000);

  test('ifcx changes: every version can be worked out, a change is kept as it was sent and the chain ties them together', async (assert) => {
    const s = await store();
    const id = await house('Versioner');
    const FIRE = 'bsi::ifc::prop::FireRating';
    // Written with its own spacing and letters beyond ASCII: the sum is that of the bytes.
    const doc = JSON.parse(await textOf(s, id, { layer: 'hus', base: 2, data: [{ path: 'vagg-a', attributes: { [FIRE]: 'EI90', text: 'Åäö 🏠', kropp: { points: Array.from({ length: 1200 }, (_x, i) => [i, 0, 1]) } } }] }));
    const text = JSON.stringify(doc, null, 2) + '\n';
    const first = await s.addChange(id, text, { message: 'Åsa bytte 🏠' });
    const second = await s.addChange(id, await textOf(s, id, { layer: 'hus', base: 3, data: [{ path: 'plan1', children: { B: null } }] }));
    const bytes = new TextEncoder().encode(text);
    const kv = await s.changeFile(id, first.change);
    assert.ok(kv.bytes.length === bytes.length && kv.bytes.every((b, i) => b === bytes[i]), 'byte for byte');
    // What is written about a version is outside the sums and can go; the version and the chain stand.
    assert.equal((await s.receipts(id, 2))[0].message, 'Åsa bytte 🏠');
    const chained = (await s.receipts(id)).map((r) => r.chain); await s.setMessage(id, 3, '');
    assert.deepEqual([(await s.receipts(id, 2))[0].message, (await s.receipts(id)).map((r) => r.chain)], ['', chained]);
    assert.ok(!new TextDecoder().decode((await s.changeFile(id, first.change)).bytes).includes('Åsa'), 'and never in the text');
    const all = await s.receipts(id);
    assert.deepEqual(all.map((r) => [r.version, r.layer]), [[1, 'hus'], [2, 'brand'], [3, 'hus'], [4, 'hus']]);
    assert.deepEqual(all.map((r) => r.previous_chain), [null].concat(all.slice(0, 3).map((r) => r.chain)));
    assert.deepEqual((await s.receipts(id, 3)).map((r) => r.change), [second.change], 'what is new since version 3');
    const work = D.require('data/ifcx-graph').session();
    try {
      assert.deepEqual(await work.chain(all.map((r) => r.change)), all.map((r) => r.chain));
      assert.deepEqual(await work.sums([facit.SUMS.text]), [facit.SUMS.sum]);
      assert.deepEqual(await work.chain([facit.SUMS.sum, facit.SUMS.sum]), facit.SUMS.chain, 'as worked out by another program');
    } finally { work.close(); }
    const fire = async (n) => JSON.parse((await taken(await s.version(id, n))).nodes.find((x) => x[0] === 'vagg-a')[3])[FIRE];
    assert.deepEqual([await fire(1), await fire(2), await fire(3), await fire(4)], ['EI30', 'EI30', 'EI90', 'EI90']);
    // The part `ifcx` of a change is a file any reader takes: laid on top as a layer it gives the same graph.
    const reader = D.require('data/ifcx-graph');
    const laid = await reader.open([facit.LAYERS[0], { id: 'x', data: doc.ifcx.data }, facit.LAYERS[1]].map((l) => ({ name: l.id + '.ifcx', bytes: new TextEncoder().encode(JSON.stringify({ header: Object.assign({ id: l.id }, HEADER), data: l.data })).buffer })));
    assert.deepEqual(asText(await taken(await s.version(id, 3))), asText(await taken(laid)));
    let said = ''; try { await s.version(id, 9); } catch (err) { said = String(err.message); }
    assert.equal(said, D.t('ifcxgraph.err.version', { n: 9, last: 4 }));
    const meta = await datasets.get(id);
    const exporter = D.require('io/export');
    if (exporter) {
      const out = await exporter.exportDataset(id, 'ifcx-original');
      assert.ok(out.filename.endsWith('.zip') && out.blob.size > 0, 'the changes leave with the files they build on: ' + out.filename);
      const inZip = await D.require('platform/storage/zip').readZip(new Uint8Array(await out.blob.arrayBuffer()));
      const names = inZip instanceof Map ? Array.from(inZip.keys()) : Object.keys(inZip);
      assert.deepEqual(names.sort(), ['brand.ifcx', 'change-3.json', 'change-4.json', 'hus.ifcx']);
    }
    assert.deepEqual([meta.ifcx.changes, meta.ifcx.layers, meta.ifcx.conflicts], [4, 2, 1], 'the facts follow');
    assert.deepEqual((await s.disagreements(id)).map((d) => [d.path, d.name, d.layer, d.below]), [['vagg-b', FIRE, 1, 0]]);
    // Two sent at the same time come one after the other.
    const two = await Promise.all([1, 2].map(async (i) => s.addChange(id, await textOf(s, id, { layer: 'brand', base: 4, data: [{ path: 'dorr', attributes: { ['p' + i]: i } }] }))));
    assert.deepEqual(two.map((r) => [r.version, r.merged]), [[5, false], [6, true]]);
    return 'ok';
  }, 60000);

  test('ifcx changes: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
  });
})();
