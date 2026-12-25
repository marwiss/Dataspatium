// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of Möbelkontroll (P-429; analysis/furniture-core, analysis/furniture-checks and its card) on the house of the design checks. No network. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const { house } = D.require('tests/house-fixture');
  const { t } = D.require('ui/i18n');
  const created = [];
  async function waitFor(fn, ms, what) { const end = performance.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (performance.now() > end) throw new Error('timeout waiting for ' + what); await new Promise((r) => setTimeout(r, 30)); } }
  async function model(name, o) {
    const made = house(o);
    const ds = await D.require('io/import').run(new File([made.text], name + '.ifc'), { format: 'model' }, null, name);
    created.push(ds.id);
    return { ds, ids: made.ids };
  }
  // In Rum 1 (4.2–8 × 0–5 m, its door at x 4.15, y 2.5–3.5), the wardrobe and the sofa with room, the shelf shut in, the chest at the door.
  const FURNITURE = [
    ['Garderob', 0, [7.4, 0, 0], [8, 1.2, 2.1], 'USERDEFINED'], ['Soffa', 0, [5, 4.1, 0], [7, 5, 0.8], 'SOFA'], ['Byra', 0, [4.3, 2.6, 0], [4.7, 3.4, 0.9], 'FILECABINET'],
    ['Hylla', 0, [4.2, 0, 0], [6.2, 0.3, 2], 'SHELF'], ['Bord', 0, [4.2, 0.5, 0], [6.2, 1.2, 0.72], 'TABLE'], ['Stol', 0, [5, 3.7, 0], [5.4, 4.05, 0.9], 'CHAIR'],
    ['Matta', 0, [5, 2, 0], [7, 4, 0.01], 'NOTDEFINED'], ['Skap', 0, [6.5, 2, 0], [7.8, 3.2, 2.3], 'NOTDEFINED'],
  ];
  const found = (r) => Object.fromEntries(r.checks.filter((c) => c.count).map((c) => [c.id, c.ids]));

  test('furniture: a shut in shelf, a chest before the door and a cupboard larger than the door are found, a chair and a rug are not in the way (P-429)', async (assert) => {
    const checks = await D.ensure(['draw'], () => D.require('analysis/furniture-checks'));
    const { ds, ids } = await model('Möbelprov', { furniture: FURNITURE });
    const r = await checks.run(ds.id);
    assert.deepEqual([r.furniture, r.unread], [6, []], 'without the chair and the rug');
    const all = found(r);
    assert.deepEqual([all.M01, all.M02, all.M03, Object.keys(all).length], [[ids.Hylla], [ids['Dorr 1']], [ids.Skap], 3]);
    const of = (id) => r.checks.find((c) => c.id === id).examples[0];
    assert.deepEqual([of('M01').others.includes('Bord'), of('M02').others], [true, ['Byra']]);
    assert.deepEqual([of('M03').size, of('M03').door].map((l) => l.map((v) => Math.round(v * 100) / 100)), [[1.2, 1.3, 2.3], [0.9, 2.05]]);
    assert.deepEqual(found(await checks.run(ds.id, { front: 0.2, pass: 0.2 })), { M02: [ids['Dorr 1']], M03: [ids.Skap] }, 'with less space asked for');
    const bare = await checks.run((await model('Möbelprov utan möbler', {})).ds.id);
    assert.deepEqual([bare.unread[0].why, bare.checks.map((c) => c.status)], ['furniture', ['unread', 'unread', 'unread']], 'not made is not passed');
    return `${r.seconds} s`;
  }, 120000);

  test('furniture: a fitting needs its free space on the side away from its wall (P-430)', async (assert) => {
    const { create: core } = await D.ensure(['draw'], () => D.require('analysis/furniture-core'));
    const box = (id, kind, a, b, wall) => {
      const pos = []; for (const z of [a[2], b[2]]) for (const [x, y] of [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]]) pos.push(x, y, z);
      return { id, kind, wall: !!wall, pos, ix: [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] };
    };
    // A back wall along y = 0 and one across the room `far` away; a toilet, 0.36 by 0.65 m, between a washbasin and a side wall.
    const wc = (far, kind = 'fitting') => core({ items: [box(1, 'block', [0, -0.1, 0], [4, 0, 2.5], true), box(2, 'block', [0, far, 0], [4, far + 0.1, 2.5], true), box(3, 'block', [-0.1, 0, 0], [0, 3, 2.5], true),
      box(10, kind, [0.3, 0, 0], [0.66, 0.65, 0.42]), box(11, 'fitting', [0.8, 0, 0.72], [1.4, 0.45, 0.87]), box(12, 'fitting', [3, 0, 0], [3.9, 0.9, 0.03])] });
    assert.deepEqual([wc(1.65).findings.M01, wc(1.65).fittings], [[], 3], 'a metre before it is enough, with the washbasin close beside');
    assert.deepEqual(wc(1.2).findings.M01.map((x) => [x.id, x.others]), [[10, [2]], [12, [2]]], 'the toilet and the shower are too near the wall across, the washbasin is not');
    assert.deepEqual(wc(1.65, 'furniture').findings.M01.map((x) => x.id), [10], 'as furniture its longer sides would be asked for');
    const { ds, ids } = await model('Inredningsprov', { furniture: [['Toalett', 0, [4.2, 0, 0], [4.85, 0.36, 0.42], 'TOILETPAN', 'IFCSANITARYTERMINAL'], ['Skap', 0, [5.2, 0, 0], [6, 0.6, 2], 'NOTDEFINED']] });
    const r = await D.require('analysis/furniture-checks').run(ds.id);
    assert.deepEqual([r.furniture, r.fittings], [1, 1]);
    assert.ok(!r.unread.length && ids.Toalett, JSON.stringify(r.unread));
    const only = await D.require('analysis/furniture-checks').run((await model('Bara inredning', { furniture: [['Toalett', 0, [4.2, 0, 0], [4.85, 0.36, 0.42], 'TOILETPAN', 'IFCSANITARYTERMINAL']] })).ds.id);
    assert.deepEqual([only.unread.map((u) => [u.why, u.checks]), only.checks.map((c) => c.status)], [[['pieces', ['M03']]], ['pass', 'pass', 'unread']], 'only its size against the doors is left');
    return 'ok';
  }, 120000);

  test('furniture: the card in Kontrollera says what is found and that the measures are the app\'s own (P-429)', async (assert) => {
    const card = await D.ensure(['kontrollera'], () => D.require('ui/kinds/furniture-card'));
    const { ds, ids } = await model('Möbelkort', { furniture: FURNITURE });
    const ui = D.require('ui/basic');
    const got = card.create({ ui: { button: ui.button, toast: { show() {} } }, store: { set() {} }, shell: { log() {}, activate() {} } }, ds);
    document.body.appendChild(got.el);
    try {
      const el = got.el;
      assert.equal(/** @type {any} */ (el.querySelector('[data-furniture-front]')).value, '0.7');
      await got.run();
      const m = await waitFor(() => el.querySelector('[data-furniture-check="M03"]'), 1000, 'the finding');
      assert.ok(m.querySelector(`[data-furniture-example="${ids.Skap}"]`), m.textContent);
      assert.ok(el.textContent.includes(t('furniture.judge')) && el.textContent.includes(t('furniture.M02.found', { names: 'Byra' })), el.textContent);
    } finally { got.el.remove(); }
    return 'ok';
  }, 120000);

  test('furniture: the person\'s own rules hold for the pieces they fit, the first one first, and are kept in the browser (P-429)', async (assert) => {
    const [checks, own] = await D.ensure(['draw'], () => [D.require('analysis/furniture-checks'), D.require('analysis/furniture-rules')]);
    const piece = { typ: 'IfcSanitaryTerminal', kind: 'TOILETPAN', names: ['WC 1', null, 'Golvstående'] };
    const rules = [{ what: 'bidé', front: 1 }, { what: 'toiletpan', front: 1.2 }, { what: 'WC', front: 0.9 }];
    assert.deepEqual([own.of(rules, piece).front, own.of([{ what: 'ifcsanitaryterminal', front: 2 }], piece).front, own.of([{ what: 'golvSTÅ', front: 3 }], piece).front, own.of([{ what: 'toilet', front: 1 }], piece)], [1.2, 2, 3, null], 'a class or a type whole, a name in part');
    assert.deepEqual(own.clean({ front: 9, pass: '', rules: [{ what: ' spis ', front: '1.234' }, { what: '', front: 1 }, { what: 'x', front: '' }, null, { what: 'hylla', front: -1 }] }), { front: 5, pass: null, rules: [{ what: 'spis', front: 1.23 }, { what: 'hylla', front: 0 }] });
    // The shut in shelf needs no free space by a rule, and the wardrobe more than the room has.
    const { ds, ids } = await model('Möbelregler', { furniture: FURNITURE });
    const r = await checks.run(ds.id, { rules: [{ what: 'SHELF', front: 0 }, { what: 'garderob', front: 4.9 }] });
    assert.deepEqual([found(r).M01, r.ruled], [[ids.Garderob], 2]);
    const x = r.checks.find((c) => c.id === 'M01').examples[0];
    assert.deepEqual([x.front, x.rule], [4.9, 'garderob']);

    const card = await D.ensure(['kontrollera'], () => D.require('ui/kinds/furniture-card')); const ui = D.require('ui/basic');
    const before = await own.read();
    const make = () => { const c = card.create({ ui: { button: ui.button, toast: { show() {} } }, store: { set() {} }, shell: { log() {}, activate() {} } }, ds); document.body.appendChild(c.el); return c; };
    let one = null; let two = null;
    try {
      await own.write(null); one = make(); await one.ready;
      const set = (el, value) => { el.value = value; el.dispatchEvent(new Event('change')); };
      /** @type {any} */ (one.el.querySelector('[data-furniture-rule-add]')).click();
      set(one.el.querySelector('[data-furniture-rule-what]'), 'Garderob'); set(one.el.querySelector('[data-furniture-rule-front]'), '4.9');
      set(one.el.querySelector('[data-furniture-pass]'), '1');
      await one.saved();
      assert.deepEqual(await own.read(), { front: null, pass: 1, rules: [{ what: 'Garderob', front: 4.9 }] });
      await one.run();
      assert.ok(one.el.textContent.includes(t('furniture.rules.asked', { what: 'Garderob', m: D.require('ui/i18n').formatNumber(4.9) })), one.el.textContent);
      two = make(); await two.ready;
      assert.deepEqual([/** @type {any} */ (two.el.querySelector('[data-furniture-rule-what]')).value, /** @type {any} */ (two.el.querySelector('[data-furniture-pass]')).value], ['Garderob', '1'], 'for the next model too');
      /** @type {any} */ (two.el.querySelector('[data-furniture-rule-remove]')).click(); await two.saved();
      assert.deepEqual([(await own.read()).rules, two.el.querySelectorAll('[data-furniture-rule]').length], [[], 0]);
    } finally { if (one) one.el.remove(); if (two) two.el.remove(); await own.write(before); }
    return 'ok';
  }, 120000);

  test('furniture: cleanup', async () => { for (const id of created) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();
