// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the naming rules (P-240): the masks and expressions, the rules per class with uniqueness in the model and on a storey, the
 * file's own name, and the card Namnregler in Kontrollera, where a rule is added, tried, marked and removed. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const naming = () => D.ensure(['kontrollera'], () => D.require('data/naming'));

  test('naming rules: masks, expressions, uniqueness, a slow form and the file (P-240)', async (assert) => {
    const { sourceOf, normalise, check, toFile, fromFile, FILE } = await naming();
    const fits = (form, text) => { const re = sourceOf(form); return !!re && new RegExp(re, 'u').test(text); };
    assert.deepEqual([fits('D-###', 'D-101'), fits('D-###', 'D-1011'), fits('D-###', 'd-101'), fits('@@.?*', 'ÅÄ.x och mer'), fits('a+b', 'aab'), fits('a+b', 'a+b')], [true, false, false, true, false, true]);
    assert.deepEqual([fits('/D-\\d{2,3}/', 'D-12'), fits('/D-\\d{2,3}/', 'XD-12'), sourceOf('/(/')], [true, false, '']);
    assert.deepEqual([normalise({ cls: 'IfcDoor' }), normalise({ cls: 'IfcDoor', form: '/(/' }), normalise({ form: '#' })], [null, null, null]);
    assert.deepEqual(normalise({ cls: FILE, attribute: 'tagg', form: ' A-## ', unique: 'model' }), { cls: FILE, attribute: 'namn', form: 'A-##', unique: '' }, 'the file has no attribute and is one');
    const row = (id, typ, namn, vaning) => ({ id, guid: 'g' + id, typ, namn, vaning });
    const rows = [row(1, 'IfcDoor', 'D-101', 'P1'), row(2, 'IfcDoor', 'd-101 ', 'P2'), row(3, 'IfcDoor', '', 'P1'), row(4, 'IfcDoor', 'D-102', 'P1'), row(5, 'IfcDoor', 'D-102', 'P1'), row(6, 'IfcWallStandardCase', 'V1', 'P1')];
    const rules = [{ cls: 'IfcDoor', attribute: 'namn', form: 'D-###', unique: 'model' }, { cls: 'IfcDoor', attribute: 'namn', form: '', unique: 'storey' }, { cls: 'IfcWall', attribute: 'namn', form: 'V##', unique: '' }, { cls: FILE, attribute: 'namn', form: 'A-##', unique: '' }, { cls: 'IfcRoof', attribute: 'namn', form: '*', unique: '' }];
    const got = await check(rules, rows, 'A-1.ifc');
    assert.deepEqual(got.map((x) => [x.tried, x.count, x.ids, x.examples.map((e) => e.why)]), [
      [5, 5, [2, 3, 1, 4, 5], ['form', 'empty', 'double', 'double', 'double']], [5, 2, [4, 5], ['double', 'double']], [1, 1, [6], ['form']], [1, 1, [], ['form']], [0, 0, [], []]]);
    assert.equal((await check([rules[3]], rows, 'A-12.IFC'))[0].count, 0);
    // A form that never ends stops at the time limit, in its worker, and the rules after it are tried.
    const slow = await check([{ cls: 'IfcDoor', attribute: 'namn', form: '/(a+)+/', unique: '' }, rules[2]], rows.concat([row(7, 'IfcDoor', 'a'.repeat(60) + '!', 'P1')]), '');
    const givesUp = /AppleWebKit\//.test(navigator.userAgent) && !/Chrom(e|ium)\//.test(navigator.userAgent); // Safari's engine ends such a form itself: it fits none
    assert.deepEqual(slow.map((x) => [x.slow, x.count]), [givesUp && !slow[0].slow ? [false, 6] : [true, 0], [false, 1]]);
    // As a file and back; anything else is no such file.
    assert.deepEqual(fromFile(toFile(rules)), rules);
    assert.deepEqual([fromFile('{'), fromFile('{"rules":[]}'), fromFile('{"format":"dataspatium-naming/1","rules":[{"cls":"IfcDoor","form":"/(/"},5]}')], [null, null, []]);
    return 'ok';
  });

  test('naming rules: the card in Kontrollera adds a rule, tries it, marks what deviates and removes it (P-240)', async (assert) => {
    const mod = await naming(); const before = await mod.list();
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'namn.ifc' });
    const doors = ['D-101', 'D-102', 'Dorr'].map((n) => m.add(`IFCDOOR('${m.G()}',$,'${n}',$,$,#${m.place()},$,$,2.1,0.9,.DOOR.,$,$)`));
    m.contain(m.storeys[0], doors);
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Namn');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      await mod.save([]);
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 3000, 'the dataset');
      shell.store.set({ selectedId: ds.id });
      shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'naming');
      const press = (sel) => { const b = card.querySelector(sel); /** @type {any} */ (b.querySelector('button') || b).click(); };
      const cls = /** @type {any} */ (await waitFor(() => { const x = /** @type {any} */ (card.querySelector('[data-naming-class]')); return x && x.options.some((o) => o.value === 'IfcDoor') && x; }, 10000, 'the classes'));
      cls.value = 'IfcDoor'; cls.dispatchEvent(new Event('change', { bubbles: true }));
      const type = (text) => { const f = /** @type {any} */ (card.querySelector('[data-naming-form]')); f.value = text; f.dispatchEvent(new Event('input', { bubbles: true })); };
      type('/(/'); press('[data-naming-add]');
      await waitFor(() => card.querySelector('[data-naming-error]'), 3000, 'the expression refused');
      type('D-###'); press('[data-naming-add]');
      await waitFor(() => card.querySelector('[data-naming-rule="0"]'), 5000, 'the rule');
      press('[data-naming-run]');
      await waitFor(() => card.querySelector('[data-naming-count="1"] [data-naming-example="form"]'), 10000, 'the door that deviates');
      assert.ok(!/naming\./.test(card.textContent), 'every text is there');
      press('[data-naming-mark="0"]');
      const sel = /** @type {any} */ (await waitFor(() => D.require('data/selection').get(), 5000, 'the selection'));
      assert.equal(sel.rowids.length, 1);
      press('[data-naming-remove="0"]');
      await waitFor(async () => !(await mod.list()).length, 5000, 'the rule removed');
    } finally {
      root.remove(); D.require('data/selection').clear();
      await mod.save(before);
      await D.require('data/datasets').remove(ds.id).catch(() => {});
    }
    return 'ok';
  }, 90000);
})();
