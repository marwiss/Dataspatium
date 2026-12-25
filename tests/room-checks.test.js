// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the rooms' checks (P-236): analysis/room-checks reads a model's tables and finds the rooms without a number, with another
 * room's, with a zero area, without a stated one, on no storey and with a net above the gross; and the card Rum in Kontrollera shows
 * them on its button. No network and no Python.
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
  const made = [];
  const load = async (file) => { const ds = await D.require('io/import').run(file, { format: 'model' }, null, file.name); made.push(ds.id); return ds; };
  const rooms = () => D.ensure(['draw'], () => D.require('analysis/room-checks'));

  function roomFile() {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'rum.ifc' });
    const ids = {};
    const room = (key, number, kind = '.SPACE.', form = true) => { ids[key] = m.add(`IFCSPACE('${m.G()}',$,${number === null ? '$' : `'${number}'`},$,$,#${m.place()},${form ? '#' + m.box(3, 4, 2.5) : '$'},'${key}',.ELEMENT.,${kind},$)`); return ids[key]; };
    const area = (key, net, gross) => m.quantities([ids[key]], 'Qto_SpaceBaseQuantities', Object.assign({ NetFloorArea: ['AREA', net] }, gross === undefined ? {} : { GrossFloorArea: ['AREA', gross] }));
    room('Kok', '101'); area('Kok', 12, 12.5);
    room('Hall', '102'); area('Hall', 5, 5.004);
    room('Sovrum', '102'); area('Sovrum', 11);
    room('Namnlost', null); area('Namnlost', 4);
    room('Tomt', '103'); area('Tomt', 0);
    room('Utan', '104');
    room('Formlost', '105', '.SPACE.', false);
    room('Loft', '106'); area('Loft', 20, 18);
    room('BTA', '102', '.GFA.'); area('BTA', 80, 80);
    room('Loset', '107'); area('Loset', 6);
    room('Gard', 'U1', '.EXTERNAL.'); area('Gard', 100);
    m.properties([ids.Kok], 'Pset_SpaceCommon', { NetPlannedArea: 'IFCAREAMEASURE(12.)', GrossPlannedArea: 'IFCAREAMEASURE(12.)' });
    m.aggregate(m.storeys[0], ['Kok', 'Hall', 'Sovrum', 'Namnlost', 'Tomt', 'Utan', 'Formlost', 'Loft', 'BTA'].map((k) => ids[k]));
    m.aggregate(m.building, [ids.Loset]);
    m.aggregate(m.site, [ids.Gard]);
    return { file: m.file(), ids };
  }

  test('rooms: numbers, areas, storeys and net against gross, each found where it is and nowhere else (P-236)', async (assert) => {
    const mod = await rooms();
    const { file, ids } = roomFile();
    const ds = await load(file);
    const r = await mod.run(ds.id);
    const of = (id) => r.checks.find((c) => c.id === id);
    assert.equal(r.parts, 11);
    assert.deepEqual(['R01', 'R02', 'R03', 'R04', 'R05', 'R06'].map((id) => [id, of(id).status, of(id).ids]), [
      ['R01', 'fail', [ids.Namnlost]], ['R02', 'fail', [ids.Hall, ids.Sovrum]], ['R03', 'fail', [ids.Tomt, ids.Formlost]],
      ['R04', 'info', [ids.Utan]], ['R05', 'fail', [ids.Loset]], ['R06', 'fail', [ids.Loft]]]);
    const said = (id, i = 0) => mod.detailOf(of(id), of(id).examples[i]);
    assert.ok(/NetFloorArea 20 m²/.test(said('R06')) && /18 m²/.test(said('R06')), said('R06'));
    assert.deepEqual([said('R02'), said('R03'), said('R03', 1)], [D.t('roomcheck.R02.others', { n: 1 }), '', D.t('roomcheck.R03.form')]);
    assert.equal(of('R05').examples[0].namn, '107 Loset');
    const empty = await mod.run((await load(D.require('tests/fixtures/small-ifc').start({ name: 'tom.ifc' }).file())).id);
    assert.deepEqual([empty.parts, empty.checks.every((c) => c.status === 'unread')], [0, true], 'a model without rooms is not said to pass');
    return JSON.stringify(r.counts);
  }, 60000);

  test('rooms: the drawn area against the planned and a smallest area, by the person\'s limits alone, a room without an area measured on its form (P-813)', async (assert) => {
    const mod = await rooms();
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'program.ifc' });
    const ids = {};
    const room = (key, planned, net, set = 'NetPlannedArea') => {
      ids[key] = m.add(`IFCSPACE('${m.G()}',$,'${key}',$,$,#${m.place()},#${m.box(3, 4, 2.5)},'${key}',.ELEMENT.,.SPACE.,$)`);
      if (net) m.quantities([ids[key]], 'Qto_SpaceBaseQuantities', { NetFloorArea: ['AREA', net] });
      if (planned) m.properties([ids[key]], 'Pset_SpaceCommon', { [set]: `IFCAREAMEASURE(${planned.toFixed(2)})` });
    };
    room('Sovrum 1', 12, 10); room('Sovrum 2', 10, 10.04); room('Kok', 10, 10.8); room('Klader', null, 2); room('Hall', 14, null); room('Bad', 12, null, 'GrossPlannedArea');
    m.aggregate(m.storeys[0], Object.values(ids));
    const ds = await load(m.file());
    const of = (r, id) => r.checks.find((c) => c.id === id);
    const plain = await mod.run(ds.id);
    assert.deepEqual([plain.planned, of(plain, 'R07').ids, of(plain, 'R08').status], [5, [ids['Sovrum 1'], ids.Kok, ids.Hall], 'off'], 'the hall is 12 m² by its form, the bathroom\'s gross is as planned');
    assert.equal(mod.detailOf(of(plain, 'R07'), of(plain, 'R07').examples[0]), D.t('roomcheck.R07.short', { area: '10', planned: '12', differ: '2' }));
    assert.equal(mod.detailOf(of(plain, 'R07'), of(plain, 'R07').examples[1]), D.t('roomcheck.R07.over', { area: D.require('ui/i18n').formatNumber(10.8), planned: '10', differ: D.require('ui/i18n').formatNumber(0.8) }));
    const typed = await mod.run(ds.id, { differ: 10, least: 10.5 });
    assert.deepEqual([of(typed, 'R07').ids, of(typed, 'R08').ids], [[ids['Sovrum 1'], ids.Hall], [ids['Sovrum 1'], ids['Sovrum 2'], ids.Klader]]);
    assert.deepEqual(of(await mod.run(ds.id, { least: 10.5, only: 'SOVRUM' }), 'R08').ids, [ids['Sovrum 1'], ids['Sovrum 2']], 'only the rooms named so');
    const none = await mod.run((await load(roomFile().file)).id);
    assert.equal(of(none, 'R07').status, 'pass', 'the kitchen is as planned');
    return 'ok';
  }, 90000);

  test('rooms: the card Rum in Kontrollera runs on its button and marks the rooms it found (P-236)', async (assert) => {
    const ds = await load(roomFile().file);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 3000, 'the dataset');
      shell.store.set({ selectedId: ds.id });
      shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'rooms');
      const press = (sel) => { const b = card.querySelector(sel); /** @type {any} */ (b.querySelector('button') || b).click(); };
      press('[data-rooms-run]');
      await waitFor(() => card.querySelector('[data-rooms-counts]'), 30000, 'the result');
      assert.equal(card.querySelector('[data-rooms-counts]').getAttribute('data-rooms-counts'), '0,5,0,1');
      assert.ok(!/roomcheck\./.test(card.textContent), 'every text is there');
      assert.ok(card.querySelector('[data-rooms-off="R08"]') && !card.querySelector('[data-rooms-off="R07"]'), 'said that no smallest area is typed');
      const least = /** @type {any} */ (card.querySelector('[data-rooms-least]'));
      least.value = '5.5'; least.dispatchEvent(new Event('change'));
      press('[data-rooms-run]');
      await waitFor(() => card.querySelector('[data-rooms-check="R08"]'), 30000, 'the smallest area');
      assert.ok(!/roomcheck\./.test(card.textContent), 'its texts too');
      press('[data-rooms-mark="R06"]');
      const sel = await waitFor(() => D.require('data/selection').get(), 5000, 'the selection');
      assert.equal(sel.rowids.length, 1);
    } finally {
      root.remove();
      D.require('data/selection').clear();
      for (const id of made.splice(0)) await D.require('data/datasets').remove(id).catch(() => {});
    }
    return 'ok';
  }, 90000);
})();
