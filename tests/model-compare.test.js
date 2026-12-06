// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Jämför versioner: two versions of a model differ by element (GlobalId) and property, answered in the ids of each file;
 * a snapshot of the same dataset is identical; the panel lists the differences, colours the model, draws the other version and
 * marks the elements; for a model fetched from Dataregium the panel shows the server's change set of the fetched version.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const selection = D.require('data/selection');
  const modelDiff = D.require('data/model-diff');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  let a = null; let b = null; let diff = null;

  test('model compare: two versions differ by element and property, in the ids of each file, and a snapshot is identical to its dataset', async (assert) => {
    a = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Jämför A');
    // The same building with a property changed, a wall renamed and the slab replaced by one with another GlobalId.
    const text = fixtures.ifcText({ walls: 2 }).replace("IFCLABEL('EI60')", "IFCLABEL('EI30')").replace("'Vägg 2.1'", "'Vägg 2.1 ny'").replace(/IFCSLAB\('([^']+)'/, (m, g) => `IFCSLAB('${g.slice(0, -1)}Z'`);
    b = await importer.run(new File([text], 'testhus.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Jämför B');
    diff = await modelDiff.diff(a.id, { datasetId: b.id });
    assert.equal(diff.counts.here, 10, 'elements and spatial structure'); assert.equal(diff.counts.there, 10);
    assert.equal(diff.counts.onlyHere, 1, 'the slab only in A'); assert.equal(diff.counts.onlyThere, 1, 'the other slab only in B');
    assert.equal(diff.counts.changed, 2, 'the wall with EI30 and the renamed wall: ' + JSON.stringify(diff.changed));
    const fire = diff.changed.find((e) => e.fields.some((f) => f.name === 'Pset_WallCommon.FireRating'));
    assert.ok(fire && fire.fields[0].here === 'EI60' && fire.fields[0].there === 'EI30', 'the property that differs, here and there');
    const renamed = diff.changed.find((e) => e.fields.some((f) => f.name === 'namn'));
    assert.ok(renamed && renamed.namn === 'Vägg 2.1' && renamed.fields.find((f) => f.name === 'namn').there === 'Vägg 2.1 ny', 'the attribute that differs');
    assert.ok(diff.onlyThere[0].id > 0 && diff.onlyThere[0].typ === 'IfcSlab' && diff.onlyHere[0].typ === 'IfcSlab' && diff.changed.every((e) => e.idThere > 0), 'ids of each file');
    assert.ok(diff.other.bytes && diff.other.bytes.byteLength > 1000 && diff.other.label === 'Jämför B', 'the other file for the 3D view');
    assert.equal(diff.truncated, false);
    const v = await datasets.snapshot(a.id, 'Före');
    const same = await modelDiff.diff(a.id, { datasetId: a.id, snapshot: v.n });
    assert.equal(same.counts.changed + same.counts.onlyHere + same.counts.onlyThere, 0, 'a snapshot of the same dataset');
    assert.ok(same.other.bytes && same.other.label === 'Före', 'with its file and label');
    const choices = await modelDiff.choices(a.id);
    assert.ok(choices[0].snapshot === v.n && choices.some((c) => c.datasetId === b.id && !c.snapshot), 'snapshots first, then the other models');
    const bad = await modelDiff.diff(a.id, { datasetId: a.id, snapshot: 99 }).catch((e) => e);
    assert.ok(bad instanceof Error, 'a version that is gone');
    return 'ok';
  }, 30000);

  test('model compare: the panel lists the differences, colours the model, draws the other version and marks the elements', async (assert) => {
    const previews = [];
    const panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, a, { preview: (p) => { previews.push(p); } });
    document.body.appendChild(panel.el);
    try {
      await waitFor(() => panel.state.choices.length, 3000, 'the choices loaded');
      panel.state.choice = b.id;
      await panel.run();
      assert.ok(panel.el.querySelector('[data-compare-counts]') && panel.el.querySelector('[data-compare-counts]').textContent.includes('Jämför B'), 'the counts name the other version');
      assert.equal(panel.el.querySelectorAll('[data-compare-only-there] > ul > li').length, 1); assert.equal(panel.el.querySelectorAll('[data-compare-changed] > ul > li').length, 2);
      assert.equal(panel.el.querySelectorAll('[data-compare-only-here] > ul > li').length, 1, 'the slab only here');
      assert.ok(panel.el.querySelector('[data-compare-changed]').textContent.includes('EI30'), 'the changed property shown');
      assert.ok(previews[0] && !previews[0].bytes && previews[0].colors.length === 2, 'green and yellow on this version');
      assert.deepEqual(previews[0].colors.map((g) => g.ids.length), [1, 2], 'the slab green, the changed walls yellow');
      await panel.toggleOther();
      const other = previews[previews.length - 1];
      assert.ok(other.bytes && other.bytes.byteLength === diff.other.bytes.byteLength && other.colors.length === 2, 'the other version drawn with red and yellow');
      assert.deepEqual(other.colors.map((g) => g.ids.length), [1, 2], 'the other slab red, the changed walls yellow');
      await panel.toggleOther();
      assert.ok(!previews[previews.length - 1].bytes, 'back to this version');
      selection.clear();
      await panel.mark();
      await waitFor(() => selection.get(), 3000, 'the selection');
      assert.equal(selection.get().rowids.length, 3, 'the slab and the changed walls marked'); assert.equal(selection.get().label, t('compare.selection.label'));
      panel.destroy();
      assert.equal(previews[previews.length - 1], null, 'the preview ends with the panel');
    } finally { panel.el.remove(); }
    return 'ok';
  }, 20000);

  test('model compare: the server\'s change set of the fetched version and its diff against another version are sources, and a whole-file version has no change set', async (assert) => {
    const opencde = D.require('api/families/opencde');
    const families = D.require('api/families/databases');
    const connectors = D.require('api/connectors');
    const CDE = 'dataspatium-asset://tests/compare-cde';
    const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const json = (data, status) => ({ kind: 'text', data: JSON.stringify(data), status });
    const set = { change_set_id: 't-9', base: { document_id: 'doc-1', version_index: 1 }, proposed_by: 'anna', approved_by: 'bo', changes: [{ step_id: 170, attribute: 'NominalValue', op: 'set', old: { type: 'IfcLabel', value: 'EI60' }, new: { type: 'IfcLabel', value: 'EI90' } }, { guid: '1Xezbq735AdBO_4DerG66G', path: 'ObjectPlacement.RelativePlacement.Location', attribute: 'Coordinates', op: 'set', old: [0, 0, 0], new: [0, 0, 100], copy: true }] };
    D.net.virtual('tests/compare-cde/', (url) => {
      const path = (url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname).split('?')[0];
      if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', documents: '1.0' }, extensions: { ifc_diff: { enabled: true, url: '/documents/1.0/documents/{document_id}/versions/{version_index}/ifc-diff/{other_index}', max_entries: 10000 } } }));
      if (path === '/documents/1.0/document-versions') return Promise.resolve(json({ versions: [{ document_id: 'doc-1', version_index: 1, version_number: '1' }, { document_id: 'doc-1', version_index: 2, version_number: '2' }, { document_id: 'doc-1', version_index: 3, version_number: '3' }] }));
      if (path === '/documents/1.0/documents/doc-1/versions/2/ifc-diff/3') return Promise.resolve(json({ a: { document_id: 'doc-1', version_index: 2 }, b: { document_id: 'doc-1', version_index: 3 }, added: [{ guid: '0NewSlab00000000000000', type: 'IfcSlab', name: 'Platta ny', storey: 'Plan 1' }], removed: [{ guid: diff.onlyHere[0].guid, type: 'IfcSlab', name: 'Platta', storey: 'Plan 1' }], changed: [{ guid: diff.changed[0].guid, type: 'IfcWall', name: diff.changed[0].namn, storey: 'Plan 2', attributes: [{ path: 'Pset_WallCommon.FireRating', old: 'EI60', new: 'EI30' }, { path: 'ObjectPlacement', old: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], new: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0.5, 1]] }, { path: 'Container', old: { guid: 'StoreyA000000000000000' }, new: { guid: 'StoreyB000000000000000' } }] }], same: 7, truncated: false }));
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
      if (path === '/documents/1.0/documents/doc-1/versions/2/ifc-changes') return Promise.resolve(json(set));
      return Promise.resolve(json({ message: 'Not Found' }, 404));
    });
    const { connector } = await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' });
    const source = (versionIndex) => ({ kind: 'file', cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-1', documentId: 'doc-1', versionIndex } });
    let panel = null;
    try {
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, Object.assign({}, a, { source: source(2) }), { preview: () => {} });
      document.body.appendChild(panel.el);
      await waitFor(() => panel.el.querySelector('[data-compare-server-load]'), 3000, 'the server block');
      await panel.loadServer();
      const result = panel.el.querySelector('[data-compare-server-result]');
      assert.ok(result && result.getAttribute('data-compare-server-result') === '2', 'two changes');
      assert.ok(result.textContent.includes('anna') && result.textContent.includes('bo') && result.textContent.includes('t-9'), 'who proposed and approved, and the topic: ' + result.textContent);
      const items = result.querySelectorAll('li');
      assert.ok(items[0].textContent.includes('#170 NominalValue') && items[0].textContent.includes('EI60 (IfcLabel)') && items[0].textContent.includes('EI90'), 'a typed value by step id: ' + items[0].textContent);
      assert.ok(items[1].textContent.includes('1Xezbq735AdBO_4DerG66G/ObjectPlacement.RelativePlacement.Location Coordinates') && items[1].textContent.includes('0, 0, 100') && items[1].textContent.includes('(copy)'), 'a copy by guid and path: ' + items[1].textContent);
      assert.ok(panel.el.querySelector('[data-compare-server-mark]'), 'the mark button');
      // The server's diff of the fetched version against another version of the document, in the panel's own lists and colours.
      const previews = [];
      panel.destroy(); panel.el.remove();
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, Object.assign({}, a, { source: source(2) }), { preview: (p) => { previews.push(p); } });
      document.body.appendChild(panel.el);
      await waitFor(() => panel.el.querySelector('[data-compare-server-versions]'), 3000, 'the versions button');
      await panel.loadServerVersions();
      assert.equal(panel.state.serverError, '', 'the versions came');
      assert.deepEqual(panel.state.choices.filter((c) => c.server).map((c) => c.server), [3, 1], 'the other versions, newest first');
      assert.equal(panel.state.choice, 'server:3', 'the newest chosen');
      await panel.run();
      assert.equal(panel.state.error, '');
      const counts = panel.el.querySelector('[data-compare-counts]');
      assert.ok(counts && counts.textContent.includes(t('compare.server.version', { n: '3' })) && counts.textContent.includes('9'), 'the counts from the server (removed + changed + same here, added + changed + same there): ' + counts.textContent);
      assert.equal(panel.el.querySelectorAll('[data-compare-only-there] > ul > li').length, 1); assert.equal(panel.el.querySelectorAll('[data-compare-only-here] > ul > li').length, 1); assert.equal(panel.el.querySelectorAll('[data-compare-changed] > ul > li').length, 1);
      const changedText = panel.el.querySelector('[data-compare-changed]').textContent;
      assert.ok(changedText.includes('EI30') && changedText.includes('StoreyB000000000000000') && changedText.includes('ObjectPlacement'), 'the attributes in words: ' + changedText);
      assert.ok(panel.state.result.onlyHere[0].id > 0 && panel.state.result.changed[0].id > 0 && panel.state.result.onlyThere[0].id === 0, 'ids of this file by GlobalId, none for the other');
      assert.ok(previews[0] && !previews[0].bytes && previews[0].colors.length === 2, 'green and yellow on this version');
      assert.ok((/** @type {any} */ (panel.el.querySelector('[data-compare-other]'))).disabled, 'no 3D of the other version');
      panel.destroy(); panel.el.remove();
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, Object.assign({}, a, { source: source(3) }), { preview: () => {} });
      document.body.appendChild(panel.el);
      await panel.loadServer();
      assert.ok(panel.el.querySelector('[data-compare-server-none]') && !panel.el.querySelector('[data-compare-server-result]'), 'a whole-file version has no change set');
      assert.equal(panel.state.serverError, '', 'and that is not an error');
    } finally {
      if (panel) { panel.destroy(); panel.el.remove(); }
      await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id);
    }
    return 'ok';
  }, 20000);

  test('model compare: the server\'s diff by STEP id names the instances under each element, apart from the unplaced and the shared, and by GlobalId none', async (assert) => {
    const opencde = D.require('api/families/opencde');
    const families = D.require('api/families/databases');
    const connectors = D.require('api/connectors');
    const i18n = D.require('ui/i18n');
    const CDE = 'dataspatium-asset://tests/compare-step';
    const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const json = (data, status) => ({ kind: 'text', data: JSON.stringify(data), status });
    const removedIds = Array.from({ length: 15 }, (_, i) => 1201 + i);
    const byStep = { a: { document_id: 'doc-1', version_index: 2 }, b: { document_id: 'doc-1', version_index: 3 }, by: 'step',
      added: [{ guid: '0NewSlab00000000000000', type: 'IfcSlab', name: 'Platta ny', storey: 'Plan 1', step_ids: [3001, 3002] }],
      removed: [{ guid: diff.onlyHere[0].guid, type: 'IfcSlab', name: 'Platta', storey: 'Plan 1', step_ids_removed: removedIds, step_ids_removed_count: 40 }],
      // A point moved in the wall's profile: its own paths are the same, an instance under it changed.
      changed: [{ guid: diff.changed[0].guid, type: 'IfcWall', name: diff.changed[0].namn, storey: 'Plan 2', attributes: [], step_ids: [1105], step_ids_removed: [1104] }],
      unplaced: [{ step_id: 5, type: 'IfcOwnerHistory', side: 'b', change: 'changed' }],
      shared: [{ step_id: 9, type: 'IfcSurfaceStyle', side: 'b', change: 'changed', objects: 340 }, { step_id: 'x', type: 'IfcBad', side: 'a', change: 'added' }], shared_count: 12000,
      same: 7, truncated: false };
    const byGuid = { a: { document_id: 'doc-1', version_index: 2 }, b: { document_id: 'doc-1', version_index: 1 }, by: 'guid', added: [], removed: [], changed: [{ guid: diff.changed[0].guid, type: 'IfcWall', name: diff.changed[0].namn, attributes: [{ path: 'Name', old: 'a', new: 'b' }], step_ids: [1105] }], unplaced: [{ step_id: 5, type: 'IfcOwnerHistory', side: 'b', change: 'changed' }], same: 9 };
    D.net.virtual('tests/compare-step/', (url) => {
      const path = (url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname).split('?')[0];
      if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', documents: '1.0' }, extensions: { ifc_diff: { enabled: true, url: '/documents/1.0/documents/{document_id}/versions/{version_index}/ifc-diff/{other_index}', max_entries: 10000 } } }));
      if (path === '/documents/1.0/document-versions') return Promise.resolve(json({ versions: [{ document_id: 'doc-1', version_index: 1, version_number: '1' }, { document_id: 'doc-1', version_index: 2, version_number: '2' }, { document_id: 'doc-1', version_index: 3, version_number: '3' }] }));
      if (path === '/documents/1.0/documents/doc-1/versions/2/ifc-diff/3') return Promise.resolve(json(byStep));
      if (path === '/documents/1.0/documents/doc-1/versions/2/ifc-diff/1') return Promise.resolve(json(byGuid));
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
      return Promise.resolve(json({ message: 'Not Found' }, 404));
    });
    const { connector } = await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' });
    const source = { kind: 'file', cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-1', documentId: 'doc-1', versionIndex: 2 } };
    let panel = null;
    try {
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, Object.assign({}, a, { source }), { preview: () => {} });
      document.body.appendChild(panel.el);
      await waitFor(() => panel.el.querySelector('[data-compare-server-versions]'), 3000, 'the versions button');
      await panel.loadServerVersions();
      assert.equal(panel.state.choice, 'server:3');
      await panel.run();
      assert.equal(panel.state.error, '');
      const by = panel.el.querySelector('[data-compare-by]');
      assert.ok(by && by.getAttribute('data-compare-by') === 'step' && by.textContent === t('compare.by.step'), 'compared by STEP id, in words');
      const here = panel.el.querySelector('[data-compare-only-here] [data-compare-steps="here"]');
      assert.ok(here && here.textContent.includes('#1201, #1202') && here.textContent.includes('#1212') && !here.textContent.includes('#1213'), 'the removed instances in this file, the first twelve: ' + (here && here.textContent));
      assert.ok(here.textContent.includes(t('compare.more', { n: i18n.formatNumber(28) })), 'and how many more the server counted');
      const there = panel.el.querySelector('[data-compare-only-there] [data-compare-steps="there"]');
      assert.ok(there && there.textContent.includes('#3001, #3002') && !there.textContent.includes('…'), 'the added instances in the other file: ' + (there && there.textContent));
      const changed = panel.el.querySelector('[data-compare-changed]');
      assert.ok(changed.querySelector('[data-compare-steps-only]'), 'an element where only instances under it changed says so');
      assert.ok(changed.querySelector('[data-compare-steps="there"]').textContent.includes('#1105') && changed.querySelector('[data-compare-steps="here"]').textContent.includes('#1104'), 'with the instances on both sides');
      assert.ok(panel.state.result.changed[0].id > 0, 'and it is coloured like any changed element');
      const shared = panel.el.querySelector('[data-compare-shared]');
      assert.ok(shared && shared.getAttribute('data-compare-shared') === '12000', 'the shared instances with the server\'s count');
      assert.equal(shared.querySelectorAll('li').length, 1, 'an instance without a STEP id is left out');
      assert.ok(shared.textContent.includes(t('compare.instance.objects', { id: '#9', type: 'IfcSurfaceStyle', change: t('compare.change.changed'), side: t('compare.side.b'), n: i18n.formatNumber(340) })), 'in words: ' + shared.textContent);
      assert.ok(shared.textContent.includes(t('compare.more', { n: i18n.formatNumber(11999) })), 'and how many more');
      const unplaced = panel.el.querySelector('[data-compare-unplaced]');
      assert.ok(unplaced && unplaced.getAttribute('data-compare-unplaced') === '1' && unplaced.textContent.includes('#5 IfcOwnerHistory'), 'the instances no object reaches');
      // Against a re-export: by GlobalId, and no STEP ids even when the answer has some.
      panel.state.choice = 'server:1';
      await panel.run();
      const guid = panel.el.querySelector('[data-compare-by]');
      assert.ok(guid && guid.getAttribute('data-compare-by') === 'guid' && guid.textContent === t('compare.by.guid'), 'compared by GlobalId, in words');
      assert.ok(!panel.el.querySelector('[data-compare-steps]') && !panel.el.querySelector('[data-compare-shared]') && !panel.el.querySelector('[data-compare-unplaced]'), 'no STEP ids, no unplaced and no shared');
      assert.ok(panel.el.querySelector('[data-compare-changed]').textContent.includes('Name'), 'the attributes as before');
    } finally {
      if (panel) { panel.destroy(); panel.el.remove(); }
      await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id);
    }
    return 'ok';
  }, 20000);

  test('model compare: Gå tillbaka hit on an older version of the server\'s document asks first, posts it on the version this copy came from, says when someone got there first, and changes nothing here (F199 b)', async (assert) => {
    const opencde = D.require('api/families/opencde');
    const families = D.require('api/families/databases');
    const connectors = D.require('api/connectors');
    const overlays = D.require('ui/overlays');
    const http = D.require('api/http');
    const CDE = 'dataspatium-asset://tests/revert-cde';
    const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const json = (data, status) => ({ kind: 'text', data: JSON.stringify(data), status });
    const world = { answer: 201, posts: [] };
    D.net.virtual('tests/revert-cde/', (url) => {
      const path = (url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname).split('?')[0];
      if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '0.4.0' }, apis: { foundation: '1.0', documents: '1.0' }, extensions: { ifc_diff: { enabled: true, url: '/documents/1.0/documents/{document_id}/versions/{version_index}/ifc-diff/{other_index}', max_entries: 10000 }, revert: { enabled: true } } }));
      if (path === '/documents/1.0/document-versions') return Promise.resolve(json({ versions: [1, 2, 3].map((n) => ({ document_id: 'doc-r', version_index: n, version_number: String(n) })) }));
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
      if (path === '/documents/1.0/documents/doc-r/revert') {
        if (world.answer === 412) return Promise.resolve(json({ code: 'version_conflict', message: 'version 4 exists' }, 412));
        return Promise.resolve(json({ document_id: 'doc-r', version_index: 4, version_number: '4', reverted_from_version_index: 1, base_version_index: 3 }, 201));
      }
      return Promise.resolve(json({ message: 'Not Found' }, 404));
    });
    const realRequest = http.request;
    http.request = (req) => { if (/\/revert$/.test(String(req.url))) world.posts.push({ method: req.method, body: JSON.parse(String(req.body)) }); return realRequest(req); };
    const realConfirm = overlays.dialog.confirm;
    const asked = [];
    let yes = false;
    overlays.dialog.confirm = async (text) => { asked.push(text); return yes; };
    const { connector } = await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' });
    let panel = null;
    try {
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      const before = await datasets.version(a.id);
      const ds = Object.assign({}, a, { source: { kind: 'file', cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-1', documentId: 'doc-r', versionIndex: 3 } } });
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, ds, { preview: () => {} });
      document.body.appendChild(panel.el);
      await waitFor(() => panel.el.querySelector('[data-compare-server-versions]'), 3000, 'the versions button');
      assert.ok(!panel.el.querySelector('[data-compare-revert]'), 'nothing to go back to before the versions are read');
      await panel.loadServerVersions();
      assert.equal(panel.state.canRevert, true, 'the server announces revert');
      assert.equal(panel.el.querySelector('[data-compare-revert]').getAttribute('data-compare-revert'), '2', 'the newest other version chosen');
      panel.state.choice = 'server:1';
      const sel = /** @type {any} */ (panel.el.querySelector('[data-compare-with]'));
      sel.value = 'server:1'; sel.dispatchEvent(new Event('change'));
      assert.equal(panel.el.querySelector('[data-compare-revert]').getAttribute('data-compare-revert'), '1', 'the button follows the choice');
      // No: nothing is sent.
      assert.equal(await panel.revertTo(), false);
      assert.ok(asked[0] && asked[0].includes('1') && asked[0].includes('3'), 'the question names the version and the base: ' + asked[0]);
      assert.equal(world.posts.length, 0, 'nothing sent without a yes');
      // Yes: the revert on the version this copy came from.
      yes = true;
      assert.equal(await panel.revertTo(), true);
      assert.deepEqual(world.posts[0], { method: 'POST', body: { version_index: 1, base_version_index: 3, message: t('compare.revert.message', { n: '1' }) } }, 'the version, the base and the message');
      const after = panel.el.querySelector('[data-compare-reverted]');
      assert.ok(after && after.getAttribute('data-compare-reverted') === '4' && after.textContent.includes('4'), 'the new version told');
      assert.equal(await datasets.version(a.id), before, 'the dataset here is as before');
      // Someone got there first: 412 says so.
      world.answer = 412;
      assert.equal(await panel.revertTo(), false);
      assert.equal(panel.state.serverError, t('compare.revert.conflict', { base: '3' }), '412 in words');
      // Whether a server announces it.
      assert.equal(opencde.canRevert({ extensions: {} }), false);
      assert.equal(opencde.canRevert({ extensions: { revert: { enabled: true } } }), true);
    } finally {
      overlays.dialog.confirm = realConfirm;
      http.request = realRequest;
      if (panel) { panel.destroy(); panel.el.remove(); }
      await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id);
    }
    return 'ok';
  }, 30000);

  test('model compare: on a server with revisions the first choice is the last version of the latest published revision before this one, named by its code and status (changed since the last construction issue)', async (assert) => {
    const opencde = D.require('api/families/opencde');
    const families = D.require('api/families/databases');
    const connectors = D.require('api/connectors');
    const CDE = 'dataspatium-asset://tests/compare-revisions';
    const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const json = (data, status) => ({ kind: 'text', data: JSON.stringify(data), status });
    const asked = [];
    const containers = { enabled: true, parts: ['list', 'revisions', 'journal'], states: ['wip', 'shared', 'published'], list_url: '/documents/1.0/projects/{project_id}/containers', container_url: '/documents/1.0/projects/{project_id}/containers/{document_id}' };
    D.net.virtual('tests/compare-revisions/', (url) => {
      const path = (url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname).split('?')[0];
      asked.push(path);
      if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', documents: '1.0' }, extensions: { containers, ifc_diff: { enabled: true, url: '/documents/1.0/documents/{document_id}/versions/{version_index}/ifc-diff/{other_index}', max_entries: 10000 } } }));
      if (path === '/documents/1.0/document-versions') return Promise.resolve(json({ versions: [1, 2, 3, 4].map((n) => ({ document_id: 'doc-r', version_index: n, version_number: String(n) })) }));
      // Revision 1 published (versions 1 and 2), revision 2 shared (version 3), revision 3 in WIP with this version, 4.
      if (path === '/documents/1.0/projects/p-1/containers/doc-r/revisions') return Promise.resolve(json([
        { revision_id: 'r1', number: 1, code: 'C01', status: 'A1', state: 'published', version_indexes: [1, 2] },
        { revision_id: 'r2', number: 2, code: 'P02', status: 'S2', state: 'shared', version_indexes: [3] },
        { revision_id: 'r3', number: 3, code: '', status: '', state: 'wip', version_indexes: [4] }]));
      if (path === '/documents/1.0/documents/doc-r/versions/4/ifc-diff/2') return Promise.resolve(json({ a: { document_id: 'doc-r', version_index: 4 }, b: { document_id: 'doc-r', version_index: 2 }, added: [], removed: [], changed: [], same: 9, truncated: false }));
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
      return Promise.resolve(json({ message: 'Not Found' }, 404));
    });
    const { connector } = await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' });
    let panel = null;
    try {
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      const source = { kind: 'file', cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-1', documentId: 'doc-r', versionIndex: 4 } };
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, Object.assign({}, a, { source }), { preview: () => {} });
      document.body.appendChild(panel.el);
      await waitFor(() => panel.el.querySelector('[data-compare-server-versions]'), 3000, 'the versions button');
      await panel.loadServerVersions();
      assert.equal(panel.state.serverError, '', 'the versions came');
      const first = panel.state.choices.find((c) => c.versionIndex);
      assert.ok(first && first.versionIndex === 2 && first.label === t('compare.server.revision', { code: 'C01', state: t('places.server.state.published'), status: ', A1', n: '2' }), 'the published revision\'s last version, before the shared one: ' + JSON.stringify(first));
      assert.equal(panel.state.choice, 'server:revision:r1', 'and chosen');
      assert.deepEqual(panel.state.choices.filter((c) => c.server && !c.versionIndex).map((c) => c.server), [3, 2, 1], 'the other versions too');
      await panel.run();
      assert.equal(panel.state.error, '');
      assert.ok(asked.includes('/documents/1.0/documents/doc-r/versions/4/ifc-diff/2'), 'compared with version 2 by the server');
    } finally {
      if (panel) { panel.destroy(); panel.el.remove(); }
      await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id);
    }
    return 'ok';
  }, 20000);

  test('model compare: cleanup', async () => {
    selection.clear();
    if (a) await datasets.remove(a.id);
    if (b) await datasets.remove(b.id);
    return 'ok';
  });
})();
