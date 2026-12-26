// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What is not new in a model (P-2483, data/element-standing): the element's Status before its type's and its whole's, one of several values,
 * that the climate counts what is new or says nothing, while the material inventory still has every element, and that the panel and the report
 * say what is left out; and (P-2484) that what is to be demolished clashes with nothing, keeps no warmth in and bounds no measured area, and
 * that what stands already needs no cost. Made-up models only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const small = D.require('tests/fixtures/small-ifc');
  const imports = D.require('io/import');
  const datasets = D.require('data/datasets');

  /** Nine walls of concrete, 1 m³ each: by their own status, by their type's, by both, by their whole's, and without. */
  function file() {
    const s = small.start({ name: 'status.ifc' }); const on = s.place();
    const wall = (name) => s.add(`IFCWALL('${s.G()}',$,'${name}',$,$,#${on},#${s.box(5, 0.2, 1)},$,.SOLIDWALL.)`);
    const names = ['Ny', 'Står', 'Rivs', 'Tillfällig', 'Utan', 'Av typen', 'Ny trots typen', 'Del', 'Ny del'];
    const w = Object.fromEntries(names.map((n) => [n, wall(n)]));
    const status = (value) => s.add(`IFCPROPERTYSET('${s.G()}',$,'Pset_WallCommon',$,(#${s.add(`IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('${value}')),$)`)}))`);
    const say = (ids, value) => s.add(`IFCRELDEFINESBYPROPERTIES('${s.G()}',$,$,$,${s.list(ids)},#${status(value)})`);
    say([w.Ny, w['Ny trots typen'], w['Ny del']], 'NEW'); say([w['Står']], 'EXISTING'); say([w.Rivs], 'DEMOLISH'); say([w['Tillfällig']], 'TEMPORARY');
    const type = s.add(`IFCWALLTYPE('${s.G()}',$,'Gammal vägg',$,$,(#${status('EXISTING')}),$,$,$,.SOLIDWALL.)`);
    s.add(`IFCRELDEFINESBYTYPE('${s.G()}',$,$,$,${s.list([w['Av typen'], w['Ny trots typen']])},#${type})`);
    const whole = wall('Helheten'); say([whole], 'EXISTING'); s.aggregate(whole, [w.Del, w['Ny del']]);
    const all = Object.values(w); s.contain(s.storeys[0], all.filter((x) => x !== w.Del && x !== w['Ny del']).concat(whole));
    s.quantities(all, 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 1] });
    s.add(`IFCRELASSOCIATESMATERIAL('${s.G()}',$,$,$,${s.list(all)},#${s.add("IFCMATERIAL('Betong',$,'concrete')")})`);
    return s.file();
  }
  const opened = () => imports.run(file(), { format: 'model' }, null, 'Status');

  test('Climate: what stands already, is demolished or is temporary is no new material (P-2483)', async (t) => {
    const climate = D.require('analysis/climate'); const ds = await opened();
    try {
      const { posts } = climate.decide(await climate.gather(ds.id));
      t.deepEqual(posts.map((p) => p.namn).sort(), ['Ny', 'Ny del', 'Ny trots typen', 'Utan'], 'the elements counted');
      t.equal(posts.reduce((n, p) => n + p.volume, 0), 4, 'the volume counted, of nine');
      const inventory = await D.require('analysis/inventory').gather(ds.id);
      t.equal(inventory.posts.length, 9, 'the material inventory has them all');
      const passport = D.require('analysis/material-passport'); const P = passport.build(await passport.gather(ds.id)); const statusOf = (/** @type {string} */ name) => P.parts.find((p) => p.name === name).status;
      t.deepEqual([statusOf('Del'), statusOf('Ny del'), statusOf('Av typen'), statusOf('Utan')], ['EXISTING', 'NEW', 'EXISTING', ''], 'the material passport reads a part\'s status as the climate does (P-2508)');
      t.deepEqual([P.totals.count, P.totals.volume, P.totals.gone.count, P.totals.gone.volume, P.parts.length], [8, 7, 2, 2, 10], 'and tells what is to be demolished or is temporary apart');
      const { legend } = await D.require('data/model-status').of(ds.id); t.deepEqual(legend.map((l) => [l.status, l.n]), [['NEW', 3], ['EXISTING', 3], ['DEMOLISH', 1], ['TEMPORARY', 1]], 'the colours by status: an element\'s own before its type\'s');
    } finally { await datasets.remove(ds.id, { quiet: true }); }
  });

  test('Status: an element\'s own before its type\'s and its whole\'s, NEW before the rest, and other words say nothing (P-2483)', (t) => {
    const standing = D.require('data/element-standing');
    t.deepEqual(['NEW', 'EXISTING; DEMOLISH', '.EXISTING.', 'NEW, EXISTING', 'UNSET', 'mounted', null].map(standing.wordOf), ['NEW', 'DEMOLISH', 'EXISTING', 'NEW', '', '', '']);
    const said = standing.saidOf([[1, 'EXISTING', 'typ'], [1, 'NEW', 'objekt'], [2, 'DEMOLISH', 'objekt'], [2, 'NEW', 'typ'], [3, 'EXISTING', 'typ'], [4, 'NOTKNOWN', 'objekt'], [4, 'EXISTING', 'typ']]);
    t.deepEqual(Array.from(said), [[1, 'NEW'], [2, 'DEMOLISH'], [3, 'EXISTING'], [4, '']]);
    const placed = standing.placed([{ id: 1, parent: 2 }, { id: 2, parent: 5 }, { id: 5, parent: 6 }, { id: 6, parent: 5 }, { id: 7, parent: 2 }], said);
    t.deepEqual(Array.from(placed), [[1, 'NEW'], [2, 'DEMOLISH'], [7, 'DEMOLISH']], 'a part has its whole\'s, and a ring of wholes ends');
    const s = standing.summary([{ id: 2, left: 'DEMOLISH' }, { id: 3, left: 'EXISTING' }, { id: 8, left: 'EXISTING', hasParts: true }], [{ id: 1, status: 'NEW' }, { id: 9 }]);
    t.deepEqual([s.n, s.unsaid, s.groups.map((g) => [g.status, g.n])], [2, 1, [['DEMOLISH', 1], ['EXISTING', 1]]]);
    t.equal(standing.summary([], [{ id: 9 }]).unsaid, 0, 'a model without a status is told nothing'); t.equal(standing.text(standing.summary([], [{ id: 9 }])), '');
  });

  test('Climate: the panel and the report say what is left out, why, and what lacks a status (P-2483)', async (t) => {
    const climate = D.require('analysis/climate'); const standing = D.require('data/element-standing'); const declaration = D.require('analysis/climate-declaration'); const say = D.require('ui/i18n').t;
    const ds = await opened(); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.append(root);
    const wait = async (fn, what) => { for (let i = 0; i < 1000; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('no ' + what); };
    try {
      const decided = climate.decide(await climate.gather(ds.id)); const left = standing.summary(decided.left, decided.elements);
      t.deepEqual([left.n, left.unsaid, left.groups.map((g) => [g.status, g.n])], [5, 1, [['DEMOLISH', 1], ['EXISTING', 3], ['TEMPORARY', 1]]], 'the whole is not counted beside its parts');
      const built = declaration.build({ name: 'Status', facts: await declaration.facts(ds.id), elements: decided.elements, left, rows: climate.compute(decided.posts), site: await declaration.site(ds.id), model: { value: 100 }, db: null, value: 'conservative' });
      const text = D.require('docgen/climate-report').text(built).replace(/\\/g, '');
      t.ok(text.includes('## ' + say('standing.section')) && text.includes(say('standing.left.EXISTING', { n: '3' })) && text.includes(say('standing.unsaid', { n: '1' })), text);
      t.ok(!/standing\./.test(text) && declaration.table(built).rows.filter((r) => r[0] === say('standing.section')).length === 3, 'the table too');
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root);
      await wait(() => shell.store.get().datasets.some((d) => d.id === ds.id), 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'climate' } }); shell.activate('analysera');
      const card = await wait(() => root.querySelector('[data-left-out]'), 'the card');
      t.equal(card.dataset.leftOut, '5'); t.ok(card.textContent.includes('Rivs') && !card.textContent.includes('Helheten') && !!card.querySelector('[data-left-out-unsaid="1"]'), card.textContent);
      t.equal(root.querySelectorAll('[data-left-out]').length, 1);
      card.open = true; const show = card.querySelector('[data-left-out-show="EXISTING"]'); (show.querySelector('button') || show).click();
      await wait(() => root.querySelector('.dm-center [data-model-view], .dm-center dm-view-bar, .dm-center canvas'), 'the model');
    } finally { root.remove(); await datasets.remove(ds.id, { quiet: true }); }
  }, 90000);

  test('Clash: what is to be demolished is in the way of nothing, and is asked for by its status (P-2484)', async (t) => {
    const s = small.start({ name: 'krock.ifc' }); const clash = D.require('analysis/clash');
    const wall = (name, x) => s.add(`IFCWALL('${s.G()}',$,'${name}',$,$,#${s.place(x)},#${s.box(4, 0.2, 3)},$,.SOLIDWALL.)`);
    const beam = (x) => s.add(`IFCBEAM('${s.G()}',$,'Balk',$,$,#${s.place(x, 0, 1)},#${s.box(0.2, 2, 0.3)},$,.BEAM.)`);
    const old = wall('Rivs', 0); const fresh = wall('Ny', 10); const beams = [beam(0), beam(10)]; s.contain(s.storeys[0], [old, fresh, ...beams]);
    s.add(`IFCRELDEFINESBYPROPERTIES('${s.G()}',$,$,$,(#${old}),#${s.add(`IFCPROPERTYSET('${s.G()}',$,'Pset_WallCommon',$,(#${s.add("IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('DEMOLISH')),$)")}))`)})`);
    const ds = await imports.run(s.file(), { format: 'model' }, null, 'Krock');
    try {
      const side = (types) => ({ datasetId: ds.id, types });
      const got = await clash.run({ a: side(['IfcWall']), b: side(['IfcBeam']) });
      t.deepEqual([got.clashes.length, got.setA, got.demolished, got.clashes[0].a.namn], [1, 1, 1, 'Ny'], 'only the wall that stays');
      const asked = await clash.run({ a: side(['IfcWall']), b: side(['IfcBeam']), only: { a: { property: JSON.stringify(['Pset_WallCommon', 'Status']) }, b: null } });
      t.deepEqual([asked.clashes.length, asked.demolished], [1, 0], 'a side that asks for a status has what it asks for'); t.equal(asked.clashes[0].a.namn, 'Rivs');
      // The same against a server (P-2515): it says how many it left out, one from before that does not; a side with a condition is worked out here.
      const said = (demolished) => clash.fromServer({ id: 'c', clashes: [], request: {}, demolished }, [{ datasetId: ds.id, documentId: 'd', versionIndex: 1 }]);
      t.deepEqual([said(3).demolished, said(0).demolished, said(null).demolished, said(undefined).demolished], [3, 0, null, null], 'null for not said');
      const status = { property: JSON.stringify(['Pset_WallCommon', 'Status']) }; const storey = { storey: 'Plan 1' }; const none = { a: null, b: null }; const types = { a: ['IfcWall'], b: ['IfcBeam', 'IfcWall'] };
      t.deepEqual([clash.asksStatus(status), clash.asksStatus(storey), clash.asksStatus(null)], [true, false, false]);
      const kept = async (a, b) => ({ a: await clash.narrowed(ds.id, types.a, a, true), b: await clash.narrowed(ds.id, types.b, b, true) }); const rows = Object.fromEntries(Array.from((await clash.infoOf(ds.id, [old, fresh, ...beams])).values()).map((x) => [x.id, x]));
      const hit = (a, b) => ({ a: { id: a, guid: rows[a].guid, type: rows[a].typ, name: '', document_id: 'd', version_index: 1 }, b: { id: b, guid: rows[b].guid, type: rows[b].typ, name: '', document_id: 'd', version_index: 1 }, kind: 'intersection', depth: 0.1, point: [0, 0, 0] });
      const both = () => clash.fromServer({ id: 'c', request: {}, demolished: 0, clashes: [hit(old, beams[0]), hit(fresh, beams[1]), hit(old, fresh)] }, [{ datasetId: ds.id, documentId: 'd', versionIndex: 1 }]);
      const one = clash.within(both(), await kept(status, null), { a: status, b: null }, types); t.deepEqual([one.clashes.map((c) => c.index), one.demolished], [[0, 2], 1], 'the wall asked for, and not the one side B left out');
      const plain = clash.within(both(), await kept(null, null), none, types); t.deepEqual([plain.clashes.map((c) => c.index), plain.demolished], [[1], 1]);
    } finally { await datasets.remove(ds.id, { quiet: true }); }
  }, 60000);

  /** A house of 6 × 5 m with a room, and an old outer wall two metres outside that is to be demolished when `old` says so. */
  function house(old) {
    const s = small.start({ name: 'hus.ifc' }); const all = [];
    const wall = (name, x, y, dx, dy) => { const w = s.add(`IFCWALL('${s.G()}',$,'${name}',$,$,#${s.place(x, y)},#${s.box(dx, dy, 2.7)},$,.SOLIDWALL.)`); all.push(w); return w; };
    wall('S', 0, -2.4, 6, 0.2); wall('N', 0, 2.4, 6, 0.2); wall('V', -2.9, 0, 0.2, 4.6); wall('O', 2.9, 0, 0.2, 4.6);
    s.properties(all.slice(), 'Pset_WallCommon', { IsExternal: 'IFCBOOLEAN(.T.)', ThermalTransmittance: 'IFCTHERMALTRANSMITTANCEMEASURE(0.2)' });
    s.quantities(all.slice(), 'Qto_WallBaseQuantities', { NetSideArea: ['AREA', 10] });
    if (old) {
      const w = wall('Gammal', 0, -4.4, 6, 0.4); s.quantities([w], 'Qto_WallBaseQuantities', { NetSideArea: ['AREA', 16] });
      s.add(`IFCRELDEFINESBYPROPERTIES('${s.G()}',$,$,$,(#${w}),#${s.add(`IFCPROPERTYSET('${s.G()}',$,'Pset_WallCommon',$,(#${s.add("IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.T.),$)")},#${s.add("IFCPROPERTYSINGLEVALUE('ThermalTransmittance',$,IFCTHERMALTRANSMITTANCEMEASURE(1.5),$)")},#${s.add(`IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('${old}')),$)`)}))`)})`);
    }
    s.contain(s.storeys[0], all); const room = s.add(`IFCSPACE('${s.G()}',$,'1',$,$,#${s.place()},#${s.box(5.6, 4.6, 2.5)},'Rum',.ELEMENT.,.INTERNAL.,$)`); s.aggregate(s.storeys[0], [room]);
    return s.file();
  }
  test('Heat and area: a wall to be demolished keeps no warmth in and bounds no area; one that stands counts (P-2484)', async (t) => {
    const energy = D.require('analysis/energy'); const measure = D.require('analysis/area-measure').measure; const got = /** @type {Record<string, any>} */ ({});
    for (const old of ['', 'DEMOLISH', 'EXISTING']) {
      const ds = await imports.run(house(old), { format: 'model' }, null, 'Hus');
      try { const env = await energy.envelopeOf(ds.id); const m = await measure(ds.id, { gross: true }); got[old] = { ua: Math.round(env.elements.reduce((n, e) => n + e.u * e.area, 0) * 10) / 10, n: env.elements.length, gone: env.gone, bta: m.bta === null ? null : Math.round(m.bta * 10) / 10, down: m.gone }; } finally { await datasets.remove(ds.id, { quiet: true }); }
    }
    t.deepEqual([got[''].ua, got[''].n, got[''].gone], [8, 4, 0]); t.deepEqual([got.DEMOLISH.ua, got.DEMOLISH.n, got.DEMOLISH.gone], [8, 4, 1], 'the old wall is out of the heat'); t.deepEqual([got.EXISTING.ua, got.EXISTING.gone], [32, 0], 'a wall that stands keeps the warmth in');
    t.ok(got[''].bta > 25 && got.DEMOLISH.bta === got[''].bta && got.DEMOLISH.down === 1, 'the area is that without the wall: ' + JSON.stringify(got));
  }, 90000);

  /** Three walls with a window each, a status on the walls and, in the last, on the window too. */
  function windows() {
    const s = small.start({ name: 'fonster.ifc' }); const all = [];
    const status = (id, set, value) => s.add(`IFCRELDEFINESBYPROPERTIES('${s.G()}',$,$,$,(#${id}),#${s.add(`IFCPROPERTYSET('${s.G()}',$,'${set}',$,(#${s.add(`IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('${value}')),$)`)}))`)})`);
    [['Rivs', 'DEMOLISH', ''], ['Står', 'EXISTING', ''], ['Byts', 'EXISTING', 'NEW'], ['Utan', '', '']].forEach(([name, wall, own], i) => {
      const w = s.add(`IFCWALL('${s.G()}',$,'Vägg ${name}',$,$,#${s.place(0, i * 5)},#${s.box(4, 0.2, 3)},$,.SOLIDWALL.)`); const o = s.add(`IFCOPENINGELEMENT('${s.G()}',$,'Öppning',$,$,#${s.place(0, i * 5, 1)},#${s.box(1, 0.4, 1)},$,.OPENING.)`);
      const f = s.add(`IFCWINDOW('${s.G()}',$,'Fönster ${name}',$,$,#${s.place(0, i * 5, 1)},#${s.box(1, 0.1, 1)},$,1.,1.,.WINDOW.,$,$)`); s.add(`IFCRELVOIDSELEMENT('${s.G()}',$,$,$,#${w},#${o})`); s.add(`IFCRELFILLSELEMENT('${s.G()}',$,$,$,#${o},#${f})`);
      if (wall) status(w, 'Pset_WallCommon', wall); if (own) status(f, 'Pset_WindowCommon', own); all.push(w, f);
    });
    s.contain(s.storeys[0], all); s.properties(all, 'Pset_Prov', { X: 'IFCLABEL(\'x\')' }); s.quantities(all, 'Qto_Prov', { NetVolume: ['VOLUME', 1] }); return s.file();
  }
  test('Status: a window that says nothing follows the wall it is in, and one that says so does not (P-2509)', async (t) => {
    const standing = D.require('data/element-standing'); const climate = D.require('analysis/climate'); const say = D.require('ui/i18n').t; const hosted = new Set();
    // By itself: its own, its whole's, then the wall's of the nearest that is in one.
    const placed = standing.placed([{ id: 1, host: 9 }, { id: 2, parent: 1 }, { id: 3, parent: 4, host: 9 }, { id: 4 }, { id: 5, host: 9 }, { id: 6, host: 7 }, { id: 7, parent: 6 }], new Map([[9, 'EXISTING'], [4, 'NEW'], [5, 'NEW']]), hosted);
    t.deepEqual([Array.from(placed), Array.from(hosted)], [[[1, 'EXISTING'], [2, 'EXISTING'], [3, 'NEW'], [4, 'NEW'], [5, 'NEW']], [1, 2]]);
    const ds = await imports.run(windows(), { format: 'model' }, null, 'Fönster');
    try {
      const data = await climate.gather(ds.id); const decided = climate.decide(data); const names = (list) => list.map((e) => e.namn).filter((n) => /^(Vägg|Fönster)/.test(n)).sort();
      t.deepEqual(names(decided.left), ['Fönster Rivs', 'Fönster Står', 'Vägg Byts', 'Vägg Rivs', 'Vägg Står']); t.deepEqual(names(decided.elements), ['Fönster Byts', 'Fönster Utan', 'Vägg Utan']);
      const s = standing.summary(decided.left, decided.elements); t.equal(s.hosted, 2); const told = standing.text(s); t.ok(told.includes(say('standing.hosted', { n: '2' })) && !/standing\.|[{}|]/.test(told), told);
      const env = await D.require('analysis/energy').envelopeOf(ds.id); t.equal(env.gone, 2, 'the wall to be demolished and its window');
      const byName = new Map(data.elements.map((e) => [e.id, e.namn])); const down = await standing.among(standing.askOf((await datasets.ensureOpen(ds.id)).engine), standing.GONE); t.deepEqual(names(Array.from(down, (id) => ({ namn: byName.get(id) || '' }))), ['Fönster Rivs', 'Vägg Rivs']);
      const passport = D.require('analysis/material-passport'); const P = passport.build(await passport.gather(ds.id)); t.equal(P.parts.find((p) => p.name === 'Fönster Rivs').status, 'DEMOLISH', 'the material passport too');
    } finally { await datasets.remove(ds.id, { quiet: true }); }
  }, 60000);

  test('Costs: what stands already needs no cost, what is to be demolished does (P-2484)', (t) => {
    const read = { money: { items: new Map([[50, { id: 50, elements: [1], parent: null, children: [], rate: 1, total: 1 }]]) }, plan: { tasks: new Map(), parts: new Map() }, types: new Map() };
    const el = (id, status) => ({ id, typ: 'IfcWall', typnamn: '', status });
    const got = D.require('data/cost-coverage').of(read, [el(1, 'EXISTING'), el(2, 'EXISTING'), el(3, 'DEMOLISH'), el(4, '')]);
    t.deepEqual([got.count, got.existing, got.missing.map((e) => e.id)], [3, 1, [3, 4]]);
  });

  /**
   * A house rebuilt as such a file often is: the walls that stand say so themselves, or by their type; a wall is taken down; new walls say NEW. The new doors
   * are of a type that says NEW, or of one that says nothing, or have an own status, and the old doors say nothing. A stair and a glazed screen are wholes with parts.
   */
  function rebuilt() {
    const s = small.start({ name: 'ombyggnad.ifc' }); const all = /** @type {number[]} */ ([]); const n = { newDoors: 0, unsaidNew: 0 };
    const set = (name, value) => s.add(`IFCPROPERTYSET('${s.G()}',$,'${name}',$,(#${s.add(`IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('${value}')),$)`)}))`); const status = (ids, name, value) => s.add(`IFCRELDEFINESBYPROPERTIES('${s.G()}',$,$,$,${s.list(ids)},#${set(name, value)})`);
    const typed = (cls, name, tail, value, ids) => s.add(`IFCRELDEFINESBYTYPE('${s.G()}',$,$,$,${s.list(ids)},#${s.add(`${cls}('${s.G()}',$,'${name}',$,$,${value ? `(#${set(cls === 'IFCWALLTYPE' ? 'Pset_WallCommon' : 'Pset_DoorCommon', value)})` : '$'},$,$,$,${tail})`)})`);
    const wall = (name, y) => { const w = s.add(`IFCWALL('${s.G()}',$,'${name}',$,$,#${s.place(0, y)},#${s.box(12, 0.2, 2.7)},$,.SOLIDWALL.)`); all.push(w); return w; };
    const door = (name, w, x, y) => { const o = s.add(`IFCOPENINGELEMENT('${s.G()}',$,'Öppning',$,$,#${s.place(x, y)},#${s.box(0.9, 0.4, 2.1)},$,.OPENING.)`); const d = s.add(`IFCDOOR('${s.G()}',$,'${name}',$,$,#${s.place(x, y)},#${s.box(0.9, 0.05, 2.1)},$,2.1,0.9,.DOOR.,$,$)`); s.add(`IFCRELVOIDSELEMENT('${s.G()}',$,$,$,#${w},#${o})`); s.add(`IFCRELFILLSELEMENT('${s.G()}',$,$,$,#${o},#${d})`); all.push(d); return d; };
    const old = [0, 1, 2, 3].map((i) => wall('Befintlig vägg ' + (i + 1), i * 4)); status(old.slice(0, 2), 'Pset_WallCommon', 'EXISTING'); typed('IFCWALLTYPE', 'Tegel 200 bef', '.SOLIDWALL.', 'EXISTING', old.slice(2));
    const down = wall('Vägg som rivs', 16); status([down], 'Pset_WallCommon', 'DEMOLISH'); const fresh = [0, 1].map((i) => wall('Ny innervägg ' + (i + 1), 20 + i * 4)); status(fresh, 'Pset_WallCommon', 'NEW');
    const quiet = /** @type {number[]} */ ([]); const told = /** @type {number[]} */ ([]); const own = /** @type {number[]} */ ([]);
    old.forEach((w, i) => { door('Befintlig dörr ' + (i + 1), w, -4, i * 4); quiet.push(door(`Ny dörr ${i + 1}A`, w, -1, i * 4)); told.push(door(`Ny dörr ${i + 1}B`, w, 2, i * 4)); if (!i) own.push(door('Ny dörr 1C', w, 4, 0)); });
    n.newDoors = quiet.length + told.length + own.length; n.unsaidNew = quiet.length; status(own, 'Pset_DoorCommon', 'NEW');
    door('Dörr som följer med', down, 0, 16); fresh.forEach((w, i) => { quiet.push(door(`Ny dörr i ny vägg ${i + 1}`, w, 0, 20 + i * 4)); n.newDoors++; });
    typed('IFCDOORTYPE', 'Innerdörr 9x21', '.DOOR.,.SINGLE_SWING_LEFT.,$,$', '', quiet); typed('IFCDOORTYPE', 'Branddörr EI30 9x21, ny', '.DOOR.,.SINGLE_SWING_LEFT.,$,$', 'NEW', told);
    const whole = (cls, name, tail, part, x, value, pset) => { const w = s.add(`${cls}('${s.G()}',$,'${name}',$,$,#${s.place(x, 30)},$,$,${tail})`); const parts = [1, 2].map((k) => s.add(part(k, s.place(x + k, 30)))); s.aggregate(w, parts); all.push(w); status([w], pset, value); return parts; };
    const parts = whole('IFCSTAIR', 'Befintlig trappa', '.STRAIGHT_RUN_STAIR.', (k, at) => `IFCSTAIRFLIGHT('${s.G()}',$,'Trapplopp ${k}',$,$,#${at},#${s.box(1, 3, 0.3)},$,$,$,$,$,.STRAIGHT.)`, 0, 'EXISTING', 'Pset_StairCommon')
      .concat(whole('IFCCURTAINWALL', 'Nytt glasparti', '.NOTDEFINED.', (k, at) => `IFCPLATE('${s.G()}',$,'Glas ${k}',$,$,#${at},#${s.box(1, 0.03, 2.4)},$,.CURTAIN_PANEL.)`, 6, 'NEW', 'Pset_CurtainWallCommon'));
    s.contain(s.storeys[0], all); s.quantities(all.concat(parts), 'Qto_Prov', { NetVolume: ['VOLUME', 0.1] }); return { file: s.file(), n };
  }
  test('Status: a house rebuilt, where new doors say nothing: how many are not counted is said before the card is opened, and they are chosen by themselves (P-2524)', async (t) => {
    const climate = D.require('analysis/climate'); const standing = D.require('data/element-standing'); const say = D.require('ui/i18n').t; const { file, n } = rebuilt(); const ds = await imports.run(file, { format: 'model' }, null, 'Ombyggnaden');
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.append(root);
    const wait = async (fn, what) => { for (let i = 0; i < 1000; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('no ' + what); };
    try {
      const decided = climate.decide(await climate.gather(ds.id)); const s = standing.summary(decided.left, decided.elements); const names = (list) => list.map((e) => e.namn).filter((x) => /^Ny/.test(x)).sort();
      // Of eleven new doors, the four of the type without a status in walls that stand are not counted; those that say NEW, by themselves or by their type, and those in new walls are.
      t.deepEqual([n.newDoors, n.unsaidNew], [11, 4]); t.deepEqual(names(decided.left), ['Ny dörr 1A', 'Ny dörr 2A', 'Ny dörr 3A', 'Ny dörr 4A']);
      t.deepEqual(names(decided.elements).filter((x) => x.startsWith('Ny dörr')), ['Ny dörr 1B', 'Ny dörr 1C', 'Ny dörr 2B', 'Ny dörr 3B', 'Ny dörr 4B', 'Ny dörr i ny vägg 1', 'Ny dörr i ny vägg 2']);
      // The four, the four old doors and the one in the wall taken down say nothing of their own: nobody but the person can tell them apart.
      t.deepEqual([s.n, s.hosted, s.unsaid, s.groups.map((g) => [g.status, g.n])], [16, 9, 0, [['DEMOLISH', 2], ['EXISTING', 14]]]);
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await wait(() => shell.store.get().datasets.some((d) => d.id === ds.id), 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'climate' } }); shell.activate('analysera'); const card = await wait(() => root.querySelector('[data-left-out]'), 'the card');
      t.equal(card.querySelector('summary').textContent, say('standing.head.hosted', { n: '16', m: '9' }), 'said without opening it'); t.equal(card.open, false);
      card.open = true; const line = card.querySelector('[data-left-out-hosted="9"]'); t.ok(line.textContent.includes(say('standing.hosted', { n: '9' })), line.textContent); const marked = Array.from(card.querySelectorAll('li')).filter((li) => li.textContent.includes(say('standing.hosted.name'))); t.equal(marked.length, 9, 'and each by name');
      // Which of the nine are new is the person's to say: nothing is chosen beforehand, a type or one at a time, and none is refused (P-2571).
      const press = (el) => (el.querySelector('button') || el).click(); const pressNew = line.querySelector('[data-left-out-new="9"]'); t.ok(pressNew.closest('.dm-row-wrap').querySelector('[data-left-out-show="hosted"]'), 'beside the button that shows them (P-2583)'); press(pressNew);
      const box = await wait(() => /** @type {any} */ (document.querySelector('[data-status-new-dialog]')), 'the dialog'); const boxes = () => Array.from(box.querySelectorAll('[data-status-new]')); const chosen = () => boxes().filter((x) => x.checked).length;
      t.deepEqual([boxes().length, chosen(), box.querySelector('[data-status-new-count]').dataset.statusNewCount], [9, 0, '0']); t.ok(box.textContent.includes(say('standing.new.help')) && box.textContent.includes(say('standing.new.in', { wall: 'Befintlig vägg 1' })) && !/standing\.|[{}|]/.test(box.textContent), box.textContent);
      const okay = () => press(box.closest('dialog').querySelector('.dm-dialog-actions dm-button[variant="primary"]')); okay(); t.equal(box.querySelector('[role="alert"]').textContent, say('standing.new.none')); t.ok(box.isConnected, 'it stays');
      const type = Array.from(box.querySelectorAll('[data-status-new-group]')).find((x) => x.dataset.statusNewGroup.startsWith('Innerdörr 9x21')); const whole = type.querySelector('[data-status-new-all]'); whole.click();
      t.deepEqual([chosen(), whole.checked, whole.indeterminate, box.querySelector('[data-status-new-every]').indeterminate, box.querySelector('[role="alert"]').hidden], [4, true, false, true, true]);
      type.querySelector('details').open = true; type.querySelector('[data-status-new]').click(); t.deepEqual([chosen(), whole.checked, whole.indeterminate], [3, false, true]); type.querySelector('[data-status-new]').click();
      okay(); const panel = await wait(() => root.querySelector('[data-changes-panel] [data-ai-changes] li'), 'the change in the model'); t.ok(panel, 'one step in the change set');
      const accept = await wait(() => { const b = root.querySelector('[data-changes-panel] [data-ai-approve]'); return b && !(b.querySelector('button') || b).disabled && b; }, 'the approval'); press(accept);
      /* While the changed file's tables are written anew the model has no elements, so both are waited for: none of the four left out, and the others there. */ const quiet = async () => { const d = climate.decide(await climate.gather(ds.id)); return !names(d.left).length && standing.summary(d.left, d.elements).n > 0; }; for (let i = 0; i < 600 && !(await quiet()); i++) { /* A press that comes while the panel is drawn anew is lost, so it is made again as a person would. */ const again = root.querySelector('[data-changes-panel] [data-ai-approve]'); if (i % 50 === 49 && again && !(again.querySelector('button') || again).disabled) press(again); await new Promise((r) => setTimeout(r, 100)); }
      const after = climate.decide(await climate.gather(ds.id)); const sum = standing.summary(after.left, after.elements); t.deepEqual([names(after.left), sum.hosted, sum.n], [[], 5, 12], 'the four new doors count, the five others follow their wall');
      t.deepEqual((await D.require('data/model').rowsOf(ds.id, "select distinct uppsattning from _properties where namn = 'Status' and varde = 'NEW' and kalla = 'objekt' and id in (select id from data where namn like 'Ny dörr%A')")).map((r) => r.uppsattning), ['Pset_DoorCommon']);
      // Undone in one step.
      await D.require('data/recipes').undo(ds.id); t.deepEqual(names(climate.decide(await climate.gather(ds.id)).left).length, 4, 'as before');
    } finally { root.remove(); await datasets.remove(ds.id, { quiet: true }); }
  }, 180000);
  test('Status: which of those that follow their wall can be said to be new, by class and schema (P-2571)', (t) => {
    const say = D.require('ui/analysis/status-new'); const left = [{ id: 2, typ: 'IfcDoor', namn: 'Dörr', hosted: true, host: 1, hasParts: true }, { id: 3, typ: 'IfcPlate', namn: 'Blad', hosted: true, parent: 2 }, { id: 4, typ: 'IfcPlate', namn: 'Karm', hosted: true, parent: 2 }, { id: 5, typ: 'IfcWall', namn: 'Vägg' }, { id: 6, typ: 'IfcVirtualElement', namn: 'Annat', hosted: true, host: 1 }];
    const got = say.candidates(left, [{ id: 1, typ: 'IfcWall', namn: 'Yttervägg' }], 'IFC4X3'); t.deepEqual([got.list.map((e) => [e.id, e.wall]), got.without], [[[2, 'Yttervägg']], 1], 'the door, not its parts, and not what has no Status'); t.equal(say.candidates(left, [], 'IFC2X3').list.length, 0);
    t.deepEqual(say.stepsOf(Array.from({ length: 501 }, (_, i) => i)).map((x) => [x.tool, x.args.status, x.args.ids.length]), [['set_status', 'NEW', 500], ['set_status', 'NEW', 1]]);
    const old = D.require('ui/analysis/left-out').card({}, { id: 'x', model: { schema: 'IFC2X3' } }, [{ id: 2, typ: 'IfcDoor', left: 'EXISTING', hosted: true, host: 1 }], []); t.ok(old.querySelector('[data-left-out-old]') && !old.querySelector('[data-left-out-new]'), 'said, not offered');
  });
  test('Status: the way from the climate to those that follow their wall (P-2524)', async (t) => {
    const { file } = rebuilt(); const ds = await imports.run(file, { format: 'model' }, null, 'Ombyggnaden'); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.append(root);
    const wait = async (fn, what) => { for (let i = 0; i < 1000; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('no ' + what); };
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await wait(() => shell.store.get().datasets.some((d) => d.id === ds.id), 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'climate' } }); shell.activate('analysera'); const card = await wait(() => root.querySelector('[data-left-out]'), 'the card'); card.open = true; const line = card.querySelector('[data-left-out-hosted="9"]');
      const show = line.querySelector('[data-left-out-show="hosted"]'); (show.querySelector('button') || show).click(); await wait(() => root.querySelector('.dm-center [data-model-view], .dm-center dm-view-bar, .dm-center canvas'), 'the model');
    } finally { root.remove(); await datasets.remove(ds.id, { quiet: true }); }
  }, 90000);
})();
