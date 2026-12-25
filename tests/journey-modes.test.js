// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Every mode but Bearbeta with a table, a collection of documents and a model, every button of the workspace and the side panels
 * pressed once and every item of the menus they open (P-35, B-168; tests/walk; Bearbeta in tests/journey-work.test.js). A fault is an error nobody caught, a text key that
 * shows, a dialog without a way out, the focus lost, a press that nothing answers to and a field that loses what was typed when the
 * person goes to another tab of the view and back. What tests/journey-first-visit.test.js goes through (the tabs, the cards' folds and the bars) is not
 * gone through again. Nothing is fetched (every question about the network is answered with no), and the datasets are the test's own.
 * `?walk=<mode>,<kind>` runs one of the walks alone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('github.sync', 'ai.section', 'finding-marks.off');
  const { test } = D.require('tests/harness');
  const { waitFor, wait } = D.require('tests/person');
  const { V, begin, calm, walk, end } = D.require('tests/walk');
  const { t } = D.require('ui/i18n');
  const MODES = ['inhamta', 'hantera', 'soka', 'rita', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela'];
  const KINDS = ['table', 'document', 'model'];
  const asked = (() => { try { return new URLSearchParams(location.search).get('walk'); } catch (_e) { return null; } })();

  for (const kind of KINDS) for (const mode of MODES) {
    test(`every button: ${mode} with the ${kind}`, async (assert) => {
      if (asked && asked !== `${mode},${kind}` && asked !== mode && asked !== kind) return 'skipped: another walk was asked for';
      const got = await walk(mode, kind);
      assert.deepEqual(got.faults, [], 'faults');
      return `${got.pressed} presses`;
    }, 300000);
  }

  test('every button: a source\'s form left for another source and another mode keeps what was typed, never the password, and an error stays with its source', async (assert) => {
    await begin(); await V.p.mode('inhamta'); await calm();
    const mode = V.p.shell.modes ? V.p.shell.modes.inhamta : null; const { store } = V.p.shell;
    const source = async (id) => { if (mode && mode.openSource) mode.openSource(id); else { store.set({ pendingImportSource: id }); await V.p.shell.activate('inhamta'); } await wait(100); await calm(); };
    const field = (type) => /** @type {any} */ (V.p.root.querySelector(`.dm-center [data-source-form="neo4j"] dm-input[type="${type}"]`));
    const type = (el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
    await source('neo4j'); await waitFor(() => field('password'), 15000, 'the form of Neo4j');
    type(field('text'), 'https://graf.example'); type(field('password'), 'hemligt');
    await source('url'); await V.p.press(V.p.named(t('import.url.fetch')), t('import.url.fetch'));
    await waitFor(() => V.p.see('.dm-center .dm-error'), 5000, 'the refusal of an empty address');
    await source('file'); assert.ok(!V.p.see('.dm-center .dm-error'), 'the address\'s error is not the file\'s');
    await V.p.mode('hantera'); await V.p.mode('inhamta'); await source('neo4j'); await waitFor(() => field('password'), 15000, 'the form again');
    assert.deepEqual([field('text').value, field('password').value], ['https://graf.example', ''], 'the address kept, the password gone');
    type(field('text'), '');
    return 'ok';
  }, 60000);

  test('every button: cleanup', end, 60000);
})();
