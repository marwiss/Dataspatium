// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the federated sample sets (B-199; presets/presets.js sampleSets, ui/import/sample-models openSet and openSetIn): every
 * set names sample models of the catalogue, its host not among its links and no more links than data/model-links allows; opening a
 * set imports its members, links them to the host and selects it, a second time reuses the datasets; a member that cannot be fetched
 * is reported while the rest are linked, and after a refused consent the other remote members are not asked for. Nothing leaves the
 * page: the remote members are made-up posts whose fetch is stubbed. Inhämta's Exempelmodeller shows a card per set.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const presets = D.require('presets');
  const datasets = D.require('data/datasets');
  const consent = D.require('platform/consent');
  const components = D.require('platform/components');
  const samples = () => D.require('ui/import/sample-models');
  const t = D.require('ui/i18n').t;
  const made = [];
  const keep = (r) => { for (const m of r.members) if (m.imported && m.dataset) made.push(m.dataset.id); return r; };
  /** A made-up remote member: a copy of a remote post under its own id, never cached. @param {string} id */
  function fake(id) {
    const base = presets.sampleModels.find((p) => p.id === 'simple-scene-infra-rail');
    return Object.assign({}, base, { id, name: 'Test ' + id, nameKey: undefined, remote: Object.assign({}, base.remote) });
  }
  const offline = () => Promise.reject(new Error('offline in the test'));
  const SET = { id: 'test-set', host: 'simple-scene-building-structural', links: ['simple-scene-building-hvac', 'simple-scene-infra-road'] };

  test('sample sets: every set names sample models, its host is not linked to itself and its links fit', async (assert) => {
    const sets = presets.sampleSets;
    const MOST = (await D.ensure(['draw'], () => D.require('data/model-links'))).MOST;
    const ids = new Set(presets.sampleModels.map((p) => p.id));
    assert.ok(sets.length >= 4, 'four sets or more');
    assert.equal(new Set(sets.map((s) => s.id)).size, sets.length, 'unique ids');
    for (const s of sets) {
      assert.ok(ids.has(s.host), 'the host is a sample model: ' + s.id);
      assert.ok(s.links.length > 0 && s.links.every((id) => ids.has(id)), 'the links are sample models: ' + s.id);
      assert.ok(!s.links.includes(s.host) && new Set(s.links).size === s.links.length, 'no host among the links, no repeats: ' + s.id);
      assert.ok(s.links.length <= MOST, 'at most ' + MOST + ' links: ' + s.id);
      assert.ok(t(s.nameKey) !== s.nameKey && t(s.descriptionKey) !== s.descriptionKey, 'texts: ' + s.id);
    }
    const housing = sets.find((s) => s.id === 'bim4lca-housing-timber');
    assert.equal(housing.host, 'bim4lca-ark-housing-timber', 'BIM4LCA housing opens on its architecture');
    assert.deepEqual(housing.links, ['bim4lca-struc-housing-timber', 'bim4lca-ele-housing-timber'], 'with its structure and electrical');
    assert.equal(sets.find((s) => s.id === 'simple-scene-all').links.length, 9, 'the whole Simple-Scene');
    return sets.length + ' sets';
  });

  test('sample sets: a set imports its members, links them to the host and selects it; a second time reuses them', async (assert) => {
    const before = (await datasets.list()).length;
    let selected = null; let mode = null;
    const ctx = { store: { set: (v) => { selected = v.selectedId; } }, shell: { log() {}, activate: (m) => { mode = m; } } };
    const r = keep(await samples().openSetIn(ctx, SET));
    assert.deepEqual(r.failed, [], 'nothing failed');
    assert.ok(r.host && r.host.source.preset === SET.host, 'the host');
    const links = D.require('data/model-links');
    const linked = await links.read(r.host.id);
    assert.deepEqual(linked, r.members.slice(1).map((m) => m.dataset.id), 'the links kept in the host');
    assert.equal(selected, r.host.id, 'the host selected');
    assert.equal(mode, 'bearbeta', 'and opened in Bearbeta');
    const count = (await datasets.list()).length;
    assert.equal(count - before, r.members.filter((m) => m.imported).length, 'one dataset per member imported');
    const again = keep(await samples().openSet(SET));
    assert.ok(again.members.every((m) => !m.imported), 'reused, not imported again');
    assert.equal((await datasets.list()).length, count, 'no new dataset');
    assert.equal(again.host.id, r.host.id, 'the same host');
    assert.deepEqual(await links.read(r.host.id), linked, 'the same links');
    return linked.length + ' links';
  }, 180000);

  test('sample sets: a member that cannot be fetched is reported, the rest linked; a refusal is not asked again', async (assert) => {
    const a = fake('test-sample-set-a'); const b = fake('test-sample-set-b');
    const models = presets.sampleModels.concat([a, b]);
    // Fetched but failing: reported, the shipped members still linked.
    const r = keep(await samples().openSet({ id: 'test-set-fail', host: SET.host, links: [a.id, 'simple-scene-building-hvac'] }, { models, fetch: offline }));
    assert.deepEqual(r.failed.map((m) => m.id), [a.id], 'the failed member named');
    assert.ok(/offline in the test/.test(r.failed[0].error), 'with its error: ' + r.failed[0].error);
    assert.ok(r.host && r.links.includes(r.members[2].dataset.id) && r.links.length === (await D.require('data/model-links').read(r.host.id)).length, 'the others linked');
    // Refused: asked once, the second remote member skipped unasked.
    const saved = localStorage.getItem('dataspatium.consent');
    const state = await D.require('tests/harness').consentKept('components');
    const asked = [];
    localStorage.removeItem('dataspatium.consent');
    try {
      await consent.set('components', null);
      consent.setAsker(async (purpose) => { asked.push(purpose); return { allow: false, remember: false }; });
      const refused = keep(await samples().openSet({ id: 'test-set-refused', host: SET.host, links: [a.id, b.id, 'simple-scene-building-hvac'] }, { models, fetch: offline }));
      assert.equal(asked.length, 1, 'asked once');
      assert.deepEqual(refused.failed.map((m) => [m.id, m.error]), [[a.id, 'refused'], [b.id, 'refused']], 'both remote members refused');
      assert.ok(refused.host && refused.links.length >= 1, 'the shipped member still linked');
    } finally {
      consent.setAsker(null);
      await consent.set('components', state);
      if (saved !== null) localStorage.setItem('dataspatium.consent', saved);
      for (const p of [a, b]) await components.remove(samples().specOf(p).id).catch(() => {});
    }
    return 'ok';
  }, 180000);

  test('sample sets: Exempelmodeller shows a card per set with its members and Öppna federerad with a tip', async (assert) => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    try {
      const ctx = { ui: { icon: () => document.createElement('span') }, store: { get: () => ({ datasets: [] }), set() {} }, shell: { log() {}, activate() {} } };
      const view = samples().view(ctx);
      view.render(el);
      const cards = el.querySelectorAll('[data-sample-set]');
      assert.equal(cards.length, presets.sampleSets.length, 'a card per set');
      for (const s of presets.sampleSets) {
        const card = el.querySelector(`[data-sample-set="${s.id}"]`);
        assert.ok(card.textContent.includes(t(s.nameKey)), 'the name: ' + s.id);
        const btn = card.querySelector(`[data-sample-set-open="${s.id}"]`);
        const inner = btn && btn.querySelector('button');
        const tip = btn && (btn.getAttribute('title') || btn.getAttribute('data-tip') || (inner && (inner.getAttribute('data-tip') || inner.getAttribute('title'))));
        assert.ok(tip, 'a tip on Öppna federerad: ' + s.id);
      }
      const housing = el.querySelector('[data-sample-set-members="bim4lca-housing-timber"]').textContent;
      assert.ok(housing.includes(t('samples.bim4lca-ark-housing-timber.name')) && housing.includes(t('samples.bim4lca-ele-housing-timber.name')), 'the members named');
      view.destroy();
      return cards.length + ' cards';
    } finally { el.remove(); }
  });

  test('sample sets: cleanup', async () => {
    for (const id of made.splice(0)) await datasets.remove(id, { quiet: true }).catch(() => {});
    return 'ok';
  });
})();
