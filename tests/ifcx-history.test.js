// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the history of an IFC5 model (P-806): two versions compared, back to an earlier one as a new, a version written as one IFCX
 * file that reads as the same graph, and old versions joined; then the history as it is shown and used. No test reaches the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const facit = D.require('tests/fixtures/ifcx-change-facit');
  const FIRE = 'bsi::ifc::prop::FireRating';
  const created = [];
  const parts = () => D.ensure(['ifcx'], () => ({ s: D.require('data/ifcx-store'), edit: D.require('data/ifcx-edit'), importer: D.require('io/importers/ifcx-graph') }));
  async function house(name, layers = facit.LAYERS) {
    const { importer } = await parts();
    const files = layers.map((l) => new File([JSON.stringify({ header: { id: l.id, ifcxVersion: 'ifcx_alpha', dataVersion: '1', author: 'u-1', timestamp: '2026-12-23T10:02:00Z' }, schemas: { ['egen::' + l.id]: { value: { dataType: 'String' } } }, data: l.data })], l.id + '.ifcx'));
    const meta = await importer.importFile((await D.ensure(['import'], () => D.require('io/importers/ifcx-layers'))).join(files), {}, name);
    created.push(meta.id);
    return meta.id;
  }
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
  const asText = (nodes, edges) => JSON.stringify([nodes.map(([id, label, name, props]) => [id, label, name, sorted(JSON.parse(String(props || '{}')))]).sort((a, b) => (a[0] < b[0] ? -1 : 1)), edges.map(([, from, to, type, props]) => String([from, to, type, props])).sort()]);
  async function graphOf(s, id, n) {
    const model = await s.version(id, n);
    try { const nodes = []; const edges = []; await model.rows('nodes', (x) => { nodes.push(...x); }); await model.rows('edges', (x) => { edges.push(...x); }); return asText(nodes, edges); } finally { model.close(); }
  }
  async function kept(id) {
    const { engine } = await datasets.ensureOpen(id); const all = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
    return asText(await all('select id, etikett, namn, egenskaper from data'), await all('select id, kalla, mal, typ, egenskaper from _edges'));
  }
  /** Six versions: a value, a move, a window that inherits with a sill of its type's taken away, a long value, and a word taken back. */
  async function worked(name) {
    const { s, edit } = await parts(); const id = await house(name);
    await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI90', { message: 'Ny klass' });
    await edit.move(id, 'brand', 'vagg-b', 'plan2');
    await edit.say(id, 'hus', [['typ', 'attributes', 'glas', 'value', 3], ['typ', 'children', 'Bank', 'value', 'bank'], ['bank', 'attributes', 'djup', 'value', 20], ['fonster', 'inherits', 'typ', 'value', 'typ'], ['fonster', 'children', 'Bank', 'delete']]);
    await edit.set(id, 'hus', 'dorr', 'kropp', { points: Array.from({ length: 1500 }, (_x, i) => [i, 0, 1]) });
    await edit.withdraw(id, 'hus', 'vagg-a', 'attributes', 'ljud');
    return { s, edit, id };
  }

  test('ifcx ask: the layers, the changes and what they say are asked with Cypher, and the answer follows a change', async (assert) => {
    const { edit, id } = await worked('Frågor'); const cypher = D.require('analysis/cypher');
    const ask = async (text) => (await cypher.run(id, text)).rows;
    assert.deepEqual(await ask('MATCH (l:Layer) RETURN l.namn, l.place ORDER BY l.place'), [['hus', 1], ['brand', 2]]);
    assert.deepEqual(await ask("MATCH (c:Change)-[:SAYS]->(v:Value)-[:ABOUT]->(o) WHERE o.id = 'vagg-a' AND c.version > 2 RETURN c.version, v.name, v.kind, v.value ORDER BY c.version"), [[3, FIRE, 'value', 'EI90'], [7, 'ljud', 'none', null]]);
    assert.deepEqual(await ask("MATCH (o)-[:HOLDS]->(v:Value) WHERE o.id = 'dorr' AND v.name = 'kropp' RETURN v.value, v.size > 4096"), [[null, 1]], 'a long value by its size');
    assert.deepEqual(await ask('MATCH (b:Change)-[:AFTER]->(a:Change) WHERE a.version = 2 RETURN b.version, b.namn'), [[3, 'Ny klass']]);
    const own = (await ask("MATCH (o) WHERE o.id = 'vagg-a' RETURN o.`" + FIRE + '`')); assert.deepEqual(own, [['EI90']], 'a property with a name of several parts');
    // The tab Cypher offers them by name, and says why the model is not changed by a query.
    const list = await datasets.list(); const ctx = { store: { get: () => ({ datasets: list, selectedId: id }), set() {} }, ui: { button: D.require('ui/basic').button, icon: D.require('ui/icons').icon, toast: D.require('ui/overlays').toast }, shell: { log() {} } };
    if (typeof document !== 'undefined') {
      const panel = D.require('ui/analysis/graph-panel').create(ctx, { mode: 'cypher' }); const made = panel.center(); const host = document.createElement('div'); host.append(made.head, ...made.body); document.body.appendChild(host);
      try {
        const select = /** @type {any} */ (Array.from(host.querySelectorAll('dm-select')).pop());
        for (let i = 0; i < 200 && !(select.options && select.options.length > 4); i++) await new Promise((r) => setTimeout(r, 25));
        assert.equal(select.options[1].label, D.t('ifcxgraph.ask.who')); select.value = '0'; select.dispatchEvent(new Event('change'));
        for (let i = 0; i < 200 && !panel.state.query.includes(':Change'); i++) await new Promise((r) => setTimeout(r, 25));
        await panel.runCypher(); assert.equal(panel.state.error, ''); assert.ok(panel.state.result.rows.length >= 5, String(panel.state.result.rows.length));
        /** @type {any} */ (host.querySelector('dm-code')).value = "MATCH (n) WHERE n.id = 'dorr' SET n.x = 1"; await panel.runCypher(); assert.equal(panel.state.error, D.t('ifcxgraph.ask.readonly'));
        panel.destroy();
      } finally { host.remove(); }
    }
    const ready = cypher.ready(await datasets.get(id)); assert.deepEqual(ready.map((q) => q.title), ['who', 'differ', 'value', 'much']);
    for (const q of ready) { assert.ok(Array.isArray(await ask(q.query)), q.title); assert.ok(D.t('ifcxgraph.ask.' + q.title) !== 'ifcxgraph.ask.' + q.title, q.title); }
    const whole = (await ask('MATCH (c:Change) RETURN count(*)'))[0][0];
    await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI120'); assert.deepEqual(await ask('MATCH (c:Change) RETURN count(*)'), [[whole + 1]], 'asked again after a change');
    assert.deepEqual(cypher.ready({ kind: 'graph' }), []);
    return 'ok';
  }, 60000);

  test('ifcx history: two versions are compared, and the way back to one is a new version', async (assert) => {
    const { s, edit, id } = await worked('Historia');
    const all = await s.compare(id, 2, 7);
    assert.deepEqual(all.filter((x) => x.path === 'vagg-a').map((x) => [x.name, x.was, x.is]), [[FIRE, { value: 'EI30' }, { value: 'EI90' }], ['ljud', { value: 40 }, null]]);
    assert.deepEqual(all.filter((x) => x.part === 'children' && x.was).map((x) => [x.node, x.name, x.was.value, x.is]), [['Plan1', 'B', 'vagg-b', null]]);
    assert.ok(all.find((x) => x.name === 'kropp').is.size > 4096, 'a long value by its size');
    assert.deepEqual(await s.compare(id, 7, 7), []);
    assert.deepEqual((await s.compare(id, 7, 2)).filter((x) => x.name === FIRE).map((x) => [x.was.value, x.is.value]), [['EI90', 'EI30']], 'the other way round');
    const then = await graphOf(s, id, 3); const back = await edit.goBack(id, 3);
    assert.deepEqual([back.map((r) => [r.version, r.layer]), await kept(id) === then], [[[8, 'hus'], [9, 'brand']], true], 'one for each layer changed since');
    assert.equal((await s.receipts(id)).length, 9, 'nothing is gone');
    let said = ''; try { await edit.goBack(id, 9); } catch (err) { said = String(err.message); }
    assert.equal(said, D.t('ifcxgraph.change.err.back.nothing', { n: 9 }));
    await edit.goBack(id, 7); assert.equal(await kept(id), await graphOf(s, id, 7), 'and forward again');
    return 'ok';
  }, 60000);

  test('ifcx history: a version is one IFCX file that reads as the same graph', async (assert) => {
    const { s, id } = await worked('Ut'); const { importer } = await parts();
    for (const n of [1, 2, 5, 7]) {
      const blob = await s.asFile(id, n); const doc = JSON.parse(await blob.text());
      assert.deepEqual([doc.header.ifcxVersion, doc.header.author, doc.imports, new Set(doc.data.map((e) => e.path)).size], ['ifcx_alpha', '', [], doc.data.length], 'an entry for each object, and no person');
      const meta = await importer.importFile(new File([blob], `v${n}.ifcx`), {}, 'v' + n); created.push(meta.id);
      assert.equal(await kept(meta.id), await graphOf(s, id, n), 'version ' + n);
    }
    const last = JSON.parse(await (await s.asFile(id, 7)).text());
    assert.deepEqual(last.data.find((e) => e.path === 'fonster').children, { Bank: null }, 'what its type has and it has not');
    assert.deepEqual(Object.keys(last.schemas).sort(), ['egen::brand', 'egen::hus']);
    return 'ok';
  }, 60000);

  test('ifcx history: old versions are joined, and the rest go on as before', async (assert) => {
    const { s, edit, id } = await worked('Ihop'); const before = await s.receipts(id);
    const [five, seven] = [await graphOf(s, id, 5), await graphOf(s, id, 7)];
    await s.squash(id, 5);
    assert.deepEqual([await graphOf(s, id, 5), await graphOf(s, id, 7), await kept(id)], [five, seven, seven]);
    const after = await s.receipts(id);
    assert.deepEqual(after.map((r) => [r.version, r.layer, r.chain]), before.slice(3).map((r) => [r.version, r.layer, r.chain]), 'numbers and chain as they were');
    assert.deepEqual([(await s.layers(id)).map((l) => l.id), await s.firstOf(id)], [['hus', 'brand'], 5]);
    // The list holds what can be opened, and says of the first that it is the older ones joined; one's own change is yours (G521, G523).
    await D.ensure(['bearbeta']); const list = D.require('ui/bearbeta/ifcx-history').section({ versions: after, from: 5, me: after[after.length - 1].author, shown: 20, ui: D.require('ui/basic'), onOpen: () => {}, onMore: () => {}, onReceive: () => {} }).content[0];
    const lines = Array.from(list.querySelectorAll('[data-ifcx-version]')); assert.deepEqual(lines.map((r) => r.getAttribute('data-ifcx-version')), ['7', '6', '5']);
    assert.ok(lines[2].textContent.includes(D.t('ifcxgraph.history.joinedto', { n: 5 })) && !lines[2].textContent.includes(D.t('ifcxgraph.history.file')), lines[2].textContent); assert.ok(lines[0].textContent.includes(D.t('ifcxgraph.you')), lines[0].textContent);
    const files = (await D.require('data/dataset-files').list(id)).map((f) => f.name);
    assert.deepEqual(files, ['brand-version-5.ifcx', 'change-6.json', 'change-7.json', 'hus-version-5.ifcx']);
    let said = ''; try { await s.version(id, 4); } catch (err) { said = String(err.message); }
    assert.equal(said, D.t('ifcxgraph.err.joined', { n: 4, from: 5 }));
    // A change made from version 6 before the joining still fits, one from version 3 does not.
    const text = (n) => s.write({ layer: 'hus', base: before[n - 1], author: 'u-9', words: [['plan1', 'attributes', 'hojd', 'value', n]] });
    assert.deepEqual([(await s.addChange(id, text(6))).version, (await s.addChange(id, text(5)).catch((err) => err)).code], [8, 'version_conflict']);
    assert.equal((await s.addChange(id, text(3)).catch((err) => err)).code, 'base_changed');
    await edit.undo(id, 6); await edit.goBack(id, 5);
    assert.equal(await kept(id), five);
    return 'ok';
  }, 60000);

  test('ifcx archive: a version with all it is made of, tried as it is, changed, joined and signed', async (assert) => {
    const { s, edit, id } = await worked('Arkivet'); const archive = D.require('data/ifcx-archive'); const zip = D.require('platform/storage/zip');
    const blob = await archive.write(id, 5, { ifc: new TextEncoder().encode('ISO-10303-21;') }); const all = await zip.readZip(blob);
    assert.deepEqual(Object.keys(all).sort(), ['README.txt', 'changes/3.json', 'changes/4.json', 'changes/5.json', 'contents.json', 'layers/1-hus.ifcx', 'layers/2-brand.ifcx', 'version-5.ifc', 'version-5.ifcx']);
    const doc = JSON.parse(zip.text(all['contents.json'])); const receipts = await s.receipts(id);
    assert.deepEqual([doc.version, doc.chain, doc.versions.map((v) => v.change)], [5, receipts[4].chain, receipts.slice(0, 5).map((r) => r.change)]);
    assert.ok(!zip.text(all['contents.json']).includes('Ny klass'), 'what is written about a version is left out');
    assert.deepEqual(new Uint8Array((await s.changeFile(id, receipts[2].change)).bytes), new Uint8Array(all['changes/3.json']), 'the change as it was sent');
    const good = await archive.check(blob);
    assert.deepEqual([good.ok, good.version, good.versions, good.faults, good.signature.state], [true, 5, 5, [], 'none']);
    /** The archive with something else in it. */
    const other = async (more, without = []) => { const x = Object.assign({}, all, more); for (const k of without) delete x[k]; return (await archive.check(await zip.createZip(x))).faults.map((f) => [f.reason, f.path || f.version]); };
    assert.deepEqual(await other({ 'changes/3.json': new TextEncoder().encode('{}') }), [['changed', 'changes/3.json']]);
    assert.deepEqual(await other({ 'mer.txt': 'x' }), [['extra', 'mer.txt']]);
    assert.deepEqual(await other({}, ['version-5.ifcx']), [['missing', 'version-5.ifcx']]);
    const list = (change) => { const d = JSON.parse(JSON.stringify(doc)); change(d); return { 'contents.json': JSON.stringify(d) }; };
    assert.deepEqual(await other(list((d) => { d.versions.splice(3, 1); })), [['order', 5]], 'a version taken out');
    assert.deepEqual(await other(list((d) => { d.versions[4].chain = d.chain = 'a'.repeat(64); })), [['chain', 5]], 'another chain');
    // A change put in the place of another, with the list and its sum made to match: the chain tells it.
    const sum = async (x) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', x)), (v) => v.toString(16).padStart(2, '0')).join('');
    const false3 = new TextEncoder().encode(zip.text(all['changes/3.json']).replace('EI90', 'EI15')); const its = await sum(false3);
    assert.deepEqual(await other(Object.assign({ 'changes/3.json': false3 }, list((d) => { d.versions[2].change = its; d.files.find((f) => f.path === 'changes/3.json').sha256 = its; }))), [['chain', 3]]);
    const no = async (x) => { try { await archive.check(x); return ''; } catch (err) { return err.message; } };
    assert.equal(await no(await zip.createZip({ 'a.txt': 'x' })), D.t('ifcxgraph.archive.err.form')); assert.equal(await no(new Blob(['x'])), D.t('ifcxgraph.archive.err.form'));
    // Joined: from the version they were joined to.
    await s.squash(id, 5); await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI15');
    const joined = await archive.check(await archive.write(id, 8)); assert.deepEqual([joined.ok, joined.first, joined.versions], [true, 5, 5]);
    // Signed by a server.
    let pair; try { pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']); } catch (_err) { return 'no Ed25519 here'; }
    const b64 = (x) => btoa(String.fromCharCode(...new Uint8Array(x))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); const part = (x) => b64(new TextEncoder().encode(JSON.stringify(x)));
    const keys = { keys: [{ kty: 'OKP', crv: 'Ed25519', kid: 'k1', use: 'sig', alg: 'EdDSA', x: (await crypto.subtle.exportKey('jwk', pair.publicKey)).x }] };
    const sign = async (more) => { const input = `${part({ alg: 'EdDSA', cty: 'application/json', kid: 'k1', typ: 'JOSE' })}.${part(Object.assign({ v: 1, kind: archive.KIND, server: 'https://cde.example', project_id: 'p1', signed_at: '2026-12-23T10:00:00Z', model_id: 'm1', version: 8, chain: joined.chain }, more))}`; return input + '.' + b64(await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(input))); };
    const signed = await archive.write(id, 8, { signature: { jws: await sign({}), keys } });
    assert.deepEqual([(await archive.check(signed)).signature.state, (await archive.check(signed, { keys, server: 'https://cde.example' })).signature.state], ['own', 'valid'], 'by the keys in it, and by the server\'s own');
    for (const more of [{ version: 7 }, { chain: 'b'.repeat(64) }, { kind: 'container_version' }]) assert.equal((await archive.check(await archive.write(id, 8, { signature: { jws: await sign(more), keys } }))).ok, false, JSON.stringify(more));
    return 'ok';
  }, 60000);

  test('ifcx history: the versions in the inspector, one of them opened, undone, saved and gone back to', async (assert) => {
    const { s, id } = await worked('Historiken'); const t = D.t;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const waitFor = async (fn, label) => { for (let i = 0; i < 600; i++) { const v = await fn(); if (v) return v; await wait(50); } throw new Error('timeout waiting for ' + label); };
    const root = document.createElement('div');
    root.style.cssText = `position:absolute; left:-10000px; width:${Math.min(innerWidth, 1400)}px; height:900px;`;
    document.body.appendChild(root);
    const files = D.require('platform/files'); const download = files.download; const saved = [];
    try {
      files.download = (blob, name) => { saved.push([blob, name]); };
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      shell.store.set({ selectedId: id }); shell.activate('bearbeta');
      const rows = () => Array.from(root.querySelectorAll('.dm-right [data-ifcx-version]'));
      const ready = () => rows().length && root.querySelector('.dm-graph-view canvas') && !root.querySelector('.dm-right dm-progress');
      await waitFor(ready, 'the versions');
      assert.deepEqual(rows().map((r) => r.getAttribute('data-ifcx-version')), ['7', '6', '5', '4', '3', '2', '1']);
      assert.ok(rows()[4].textContent.includes('3: Ny klass') && rows()[6].textContent.includes(t('ifcxgraph.history.file')), rows()[4].textContent);
      const dialog = () => /** @type {any} */ (document.querySelector('dialog[open] [data-ifcx-version-dialog]'));
      const act = (k) => { const b = dialog().querySelector(`[data-ifcx-version-act="${k}"]`); return b && (b.querySelector('button') || b); };
      const show = async (n) => { rows().find((r) => r.getAttribute('data-ifcx-version') === String(n)).click(); await waitFor(() => dialog() && dialog().querySelector('[data-ifcx-differences]'), 'version ' + n); };
      await show(1);
      assert.ok(!act('undo') && !act('join') && act('back'), 'a file is not undone');
      /** @type {any} */ (document.querySelector('dialog[open]')).close(); await waitFor(() => !dialog(), 'closed');
      await show(3);
      const said = () => Array.from(dialog().querySelectorAll('dm-kv'), (k) => k.items).flat().map((x) => [x.label, x.value]);
      assert.deepEqual(said(), [['FireRating', 'EI30 → EI90']], 'against the version before, the property by its own name (G521)');
      const against = dialog().querySelector('[data-ifcx-against-version]'); against.value = '7'; against.dispatchEvent(new Event('change'));
      await waitFor(() => said().some((x) => x[0] === 'ljud'), 'compared with another');
      assert.ok(said().some((x) => x[0] === 'ljud' && x[1] === '40 → ' + t('ifcxgraph.history.nothing')), JSON.stringify(said()));
      act('ifcx').click(); await waitFor(() => saved.length, 'the file');
      assert.equal(saved[0][1], 'Historiken-version-3.ifcx'); assert.equal(JSON.parse(await saved[0][0].text()).header.ifcxVersion, 'ifcx_alpha');
      // As an archive, here without the reader that writes IFC 4.3, and tried from the button under the versions.
      const reader = await D.ensure(['import'], () => D.require('engines/ifcx')); const toIfc = reader.toIfc; const pick = files.pick;
      try {
        reader.toIfc = async () => { throw new Error('not here'); };
        act('archive').click(); await waitFor(() => saved.length > 1, 'the archive'); assert.equal(saved[1][1], 'Historiken-version-3.zip');
        /** @type {any} */ (document.querySelector('dialog[open]')).close(); await waitFor(() => !dialog(), 'closed for the archive');
        files.pick = async () => [new File([saved[1][0]], 'a.zip')];
        const check = root.querySelector('[data-ifcx-archive-check]'); (check.querySelector('button') || check).click();
        const result = await waitFor(() => document.querySelector('dialog[open] [data-ifcx-archive-result]'), 'the result');
        assert.equal(result.getAttribute('data-ifcx-archive-result'), 'ok', result.textContent); assert.ok(result.textContent.includes(t('ifcxgraph.archive.signature.none')));
        /** @type {any} */ (document.querySelector('dialog[open]')).close();
      } finally { reader.toIfc = toIfc; files.pick = pick; }
      await waitFor(() => !document.querySelector('dialog[open]'), 'the result closed'); await show(3);
      act('undo').click(); await waitFor(() => !dialog(), 'done and closed');
      await waitFor(() => ready() && rows()[0].getAttribute('data-ifcx-version') === '8', 'the new version in the list');
      await show(2); act('back').click(); await waitFor(() => !dialog(), 'gone back');
      await waitFor(() => ready() && Number(rows()[0].getAttribute('data-ifcx-version')) > 8, 'a version after');
      assert.equal(await kept(id), await graphOf(s, id, 2));
      await show(3); act('message').click(); await waitFor(() => !dialog(), 'the message gone');
      assert.equal((await s.receipts(id))[2].message, '');
      return 'ok';
    } finally {
      files.download = download;
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }, 120000);

  test('ifcx history: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
  });
})();
