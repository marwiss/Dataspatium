// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a refused file's references to records it lacks (P-310, Dataregium's 422 `dangling_reference`): the answer read, where
 * each missing record is, the list under Dela's refusal and in Hantera's dialog, and STEP-kod, which opens at a reference with its
 * attribute's box, goes to the next and tells which are put right. Own test data; nothing goes to the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const dangling = D.require('data/dangling');
  const t = D.require('ui/i18n').t;
  const BODY = { message: 'The file refers to 2 instances it does not have', code: 'dangling_reference', origin: 'upload', dangling_count: 1200, dangling: [
    { step_id: 12, entity: 'IfcRelDefinesByProperties', guid: '0Dataspatium0000000012', attribute: 'RelatedObjects', missing: 990001, in_base: true, in_latest: true },
    { step_id: 14, entity: 'IfcPropertySet', guid: null, attribute: null, missing: 990002, in_base: false, in_latest: true },
    { step_id: 'x', entity: 'IfcWall', missing: 3 }] };

  test('dangling: the refusal is read, with where each missing record is, and a reference in a string is none', (assert) => {
    const got = dangling.read(BODY);
    assert.deepEqual(got.list, [{ id: 12, type: 'IfcRelDefinesByProperties', guid: '0Dataspatium0000000012', attribute: 'RelatedObjects', missing: 990001, why: 'base' }, { id: 14, type: 'IfcPropertySet', guid: '', attribute: '', missing: 990002, why: 'latest' }]);
    assert.ok(got.count === 1200 && got.origin === 'upload', 'the count and where it arose');
    assert.equal(dangling.read({ code: 'dangling_reference' }), null, 'nothing without a list');
    const why = (in_base, in_latest) => dangling.read({ dangling: [{ step_id: 1, missing: 2, in_base, in_latest }] }).list[0].why;
    assert.deepEqual([why(true, false), why(false, false), why(undefined, undefined), why(true, undefined)], ['gone', 'none', '', 'base']);
    assert.equal(dangling.standsIn("#5=IFCA('#7',(#6,#70));", { missing: 7 }), false, 'neither the text nor #70 is #7');
    assert.equal(dangling.standsIn('#5=IFCA((#6,#7));', { missing: 7 }), true);
    assert.equal(dangling.standsIn('#7=IFCA((#6));', { missing: 7 }), false, 'the record itself is none');
    return 'ok';
  });

  test('dangling: the server\'s answer becomes the error, and STEP-kod goes to each reference and says which is put right', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const datasets = D.require('data/datasets');
    const model = D.require('data/model');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(30); } };
    // Two of the fixture's relations get a member that is not in the file.
    const lines = fixtures.ifcText({ walls: 2 }).split('\n');
    const rels = lines.map((l, i) => [l, i]).filter(([l]) => /^#\d+=IFCRELDEFINESBYPROPERTIES/.test(String(l))).slice(0, 2);
    assert.equal(rels.length, 2);
    const list = rels.map(([l, i], n) => { lines[Number(i)] = String(l).replace(/,\(#(\d+)\),/, `,(#$1,#${990001 + n}),`); return { step_id: Number(/^#(\d+)/.exec(String(l))[1]), entity: 'IfcRelDefinesByProperties', guid: null, attribute: 'RelatedObjects', missing: 990001 + n, in_base: false, in_latest: false }; });
    const ds = await D.require('io/import').run(new File([lines.join('\n')], 'bruten.ifc', { type: 'application/x-step' }), { format: 'model' }, null, 'Bruten modell');
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      dangling.keep(ds.id, dangling.read({ dangling: list }));
      const el = await D.ensure(['cde'], () => D.require('ui/share/dangling-list').create(shell.ctx, ds.id));
      root.appendChild(el);
      assert.equal(el.querySelectorAll('[data-dangling-row]').length, 2, 'both listed');
      assert.ok(el.textContent.includes('#990002') && el.textContent.includes(t('dangling.why.none')), 'what is missing and where it is not');
      /** @type {any} */ (el.querySelector('[data-dangling-go="1"] button')).click();
      el.remove();
      const strip = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('[data-step-view]:not([hidden]) [data-step-broken]:not([hidden])'), 30000, 'STEP-kod with the references'));
      assert.ok(strip.textContent.includes(t('dangling.at', { n: '2', total: '2' })), 'at the one chosen');
      const box = await waitFor(() => root.querySelector('[data-step-edit="RelatedObjects"]'), 30000, 'the attribute\'s box');
      const field = /** @type {any} */ (box.querySelector('[data-step-edit-field]'));
      assert.ok(String(field.value).includes('#990002'), 'the box holds the reference: ' + field.value);
      /** @type {any} */ (strip.querySelector('[data-step-broken-prev] button')).click();
      await waitFor(() => strip.textContent.includes('#990001'), 5000, 'the first reference');
      const first = await waitFor(() => { const f = /** @type {any} */ (root.querySelector('[data-step-edit="RelatedObjects"] [data-step-edit-field]')); return f && String(f.value).includes('#990001') ? f : null; }, 10000, 'its box');
      assert.ok(first, 'the box follows');
      /** @type {any} */ (strip.querySelector('[data-step-broken-close] button')).click();
      await waitFor(() => strip.hidden, 2000, 'the strip away');
      assert.ok(dangling.of(ds.id), 'the list stays for the sending');
      assert.ok((await model.original(ds.id)).bytes, 'the file as it was');
      return 'ok';
    } finally {
      dangling.clear(ds.id);
      root.remove();
      await datasets.flushSaves(); await datasets.remove(ds.id);
    }
  }, 120000);
})();
