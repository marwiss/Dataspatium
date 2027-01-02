// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the lift on the way between two places (P-3332): the core on boxes counted by hand, that the way to an exit cannot take a lift
 * whatever it is given, how IFC2X3, IFC4 and IFC 4.3 say a lift and its storeys, a model with a lift whose storeys are shown, said or not
 * known, the command analysis.way, and the panel Gångvägar.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, label, ms = 20000) { const t0 = performance.now(); for (;;) { let v = null; try { v = await fn(); } catch (_e) { v = null; } if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await pause(40); } }
  const near = (assert, a, b, tol, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol, `${what}: ${a}, expected ${b}`);
  const box = (id, a, b, ...as) => {
    const pos = []; for (let i = 0; i < 8; i++) pos.push(i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]);
    return { id, as, pos: Float64Array.from(pos), ix: Uint32Array.from([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]) };
  };
  /** Three storeys of one room, 8 by 5 m, with a door out below and a shaft beside them that is no room, with walls round it and a door on each storey. */
  function tower() {
    const items = [box(20, [1, -0.2, 0], [2, -0.1, 2.1], [0, 'doors'], [0, 'exits'])];
    for (const s of [0, 1, 2]) items.push(box(100 + s, [0, 0, s * 3], [8, 5, s * 3 + 2.6], [s, 'rooms']), box(30 + s, [8, 0, s * 3], [8.2, 5, s * 3 + 2.8], [s, 'walls']), box(40 + s, [8.05, 2, s * 3], [8.15, 3, s * 3 + 2.1], [s, 'doors']));
    return { items, storeys: [0, 1, 2].map((s) => ({ name: 'Plan ' + (s + 1), floor: s * 3 })), stairs: /** @type {any[]} */ ([]) };
  }
  const shaft = () => box(50, [8.2, 1.8, -1], [9.6, 3.2, 9], [0, 'lift']);
  const walk = (x, a, b, more = {}) => Object.assign(x, { task: 'walk', a, b, need: 0.6, frame: 0.05 }, more);

  test('lift: the way goes through the doors of the shaft and up, and only the walk is counted (P-3332)', async (assert) => {
    await D.ensure(['draw']); const run = D.require('analysis/room-core').run; const a = { s: 0, at: [4, 2.5] }; const b = { s: 2, at: [4, 2.5] };
    assert.equal(run(walk(tower(), a, b)).why, 'none', 'no stair and no lift');
    const x = tower(); x.items.push(shaft()); const got = run(walk(x, a, b, { lifts: [{ id: 9, at: [0, 1, 2] }] }));
    assert.deepEqual([got.why, got.level, got.rides, got.legs.map((l) => [l.s, l.comes || '', l.goes || ''])], ['', 0, [{ id: 9, from: 0, to: 2 }], [[0, '', 'lift'], [2, 'lift', '']]], 'one ride past the storey between');
    // From (4, 2.5) to the middle of the lift at (8.9, 2.5) and the same way back, 4.9 m each, less the 0.3 m within which one stands in it.
    near(assert, got.length, 9.5, 0.5, 'the walk to it and from it'); near(assert, got.narrow.width, 0.9, 0.12, 'the door to it is the narrowest');
    const part = tower(); part.items.push(shaft()); assert.equal(run(walk(part, a, b, { lifts: [{ id: 9, at: [0, 1] }] })).why, 'none', 'it is not taken to a storey it does not reach');
    const shut = tower(); shut.items = shut.items.filter((i) => i.id !== 42).concat(shaft()); assert.equal(run(walk(shut, a, b, { lifts: [{ id: 9, at: [0, 1, 2] }] })).why, 'none', 'nor out through a wall without a door');
  });

  test('lift: the way to an exit never takes a lift, whatever it is given (P-3332)', async (assert) => {
    await D.ensure(['draw']); const run = D.require('analysis/room-core').run; const plain = run(Object.assign({ task: 'escape' }, tower()));
    const x = tower(); x.items.push(shaft()); const given = run(Object.assign({ task: 'escape', lifts: [{ id: 9, at: [0, 1, 2] }] }, x));
    assert.deepEqual(given, plain, 'the same answer with a lift as without'); assert.deepEqual(given.storeys.map((s) => s.rooms[0].distance === null), [false, true, true], 'the storeys above have no way out without a stair');
  });

  /** A file of relations alone. @param {string} schema @param {string[]} rows */
  const file = (schema, rows) => new TextEncoder().encode(['ISO-10303-21;', 'HEADER;', `FILE_SCHEMA(('${schema}'));`, 'ENDSEC;', 'DATA;', "#1=IFCBUILDINGSTOREY('s1',$,'Plan 1',$,$,$,$,$,.ELEMENT.,0.);", "#2=IFCBUILDINGSTOREY('s2',$,'Plan 2',$,$,$,$,$,.ELEMENT.,3.);", "#3=IFCBUILDINGSTOREY('s3',$,'Plan 3',$,$,$,$,$,.ELEMENT.,6.);", ...rows, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n'));
  test('lift: what each version of IFC says of a lift and the storeys it reaches (P-3332)', async (assert) => {
    await D.ensure(['draw']); const lifts = D.require('analysis/lifts'); const read = async (/** @type {string} */ schema, /** @type {string[]} */ rows) => (await lifts.read(file(schema, rows))).lifts.map((l) => [l.name, l.parts, l.storeys]);
    const on = "#20=IFCRELCONTAINEDINSPATIALSTRUCTURE('c',$,$,$,(#10,#11),#1);"; const to = (/** @type {number} */ n) => `#${20 + n}=IFCRELREFERENCEDINSPATIALSTRUCTURE('r${n}',$,$,$,(#10),#${n});`;
    assert.deepEqual(await read('IFC2X3', ["#10=IFCTRANSPORTELEMENT('a',$,'Hiss',$,$,$,$,$,.ELEVATOR.,630.,8);", "#11=IFCTRANSPORTELEMENT('b',$,'Rulltrappa',$,$,$,$,$,.ESCALATOR.,$,$);", on, to(2), to(3)]), [['Hiss', [10], [1, 2, 3]]], 'OperationType of IFC2X3');
    assert.deepEqual(await read('IFC4', ["#10=IFCTRANSPORTELEMENT('a',$,'Hiss',$,$,$,$,$,$);", "#11=IFCTRANSPORTELEMENT('b',$,'Okänd',$,$,$,$,$,.NOTDEFINED.);", "#12=IFCTRANSPORTELEMENTTYPE('t',$,'Typ',$,$,$,$,$,$,.ELEVATOR.);", "#13=IFCRELDEFINESBYTYPE('d',$,$,$,(#10),#12);", on, to(3)]), [['Hiss', [10], [1, 3]]], 'the type says it, and the storey between is not taken for reached');
    assert.deepEqual(await read('IFC4X3_ADD2', ["#10=IFCTRANSPORTELEMENT('a',$,'Hiss',$,$,$,$,$,.ELEVATOR.);", "#11=IFCTRANSPORTELEMENT('b',$,'Korg',$,$,$,$,$,.NOTDEFINED.);", "#14=IFCRELAGGREGATES('g',$,$,$,#10,(#11));", "#20=IFCRELCONTAINEDINSPATIALSTRUCTURE('c',$,$,$,(#10),#1);"]), [['Hiss', [10, 11], []]], 'its parts are it, and the storey it stands on alone says nothing');
    assert.deepEqual(await read('IFC4', []), [], 'none');
  });

  const CAR = /** @type {any} */ (['Hiss 1', 0, [7, 0.1, 0], [7.9, 1, 2.2], 'ELEVATOR', 'IFCTRANSPORTELEMENT']); const SHAFT = /** @type {any} */ (['Hiss 1', 0, [7, 0.1, 0], [7.9, 1, 5.6], 'ELEVATOR', 'IFCTRANSPORTELEMENT']);
  /** The house of the fixture with a lift, referred to from the upper storey when `said`. @param {any} lift @param {any} [o] @param {boolean} [said] */
  function house(lift, o = {}, said = false) {
    const made = D.require('tests/house-fixture').house(Object.assign({ furniture: [lift] }, o)); if (!said) return made.text;
    const storey = /#(\d+)=IFCBUILDINGSTOREY\('[^']*',\$,'Plan 2'/.exec(made.text); if (!storey) throw new Error('no upper storey');
    return made.text.replace('\nENDSEC;\nEND-ISO', `\n#99999=IFCRELREFERENCEDINSPATIALSTRUCTURE('0HouseReferencedLift00',$,$,$,(#${made.ids['Hiss 1']}),#${storey[1]});\nENDSEC;\nEND-ISO`);
  }
  test('lift: a model\'s lift is taken where its storeys are shown or said, told of where they are not, and left out of the way to an exit (P-3332)', async (assert) => {
    await D.ensure(['draw', 'import', 'analysera']); const datasets = D.require('data/datasets'); const ways = D.require('analysis/ways'); const commands = D.require('data/commands'); const kept = /** @type {string[]} */ ([]);
    const save = async (/** @type {string} */ text, /** @type {string} */ name) => { const m = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); kept.push(m.id); return m.id; };
    const a = { at: [6, 2.5], z: 0 }; const b = { at: [6, 2.5], z: 3 }; const short = (/** @type {any} */ got) => got.rooms.map((/** @type {any} */ r) => [r.name, r.from, r.distance === null ? null : Math.round(r.distance * 100), r.level]);
    try {
      const shown = await save(house(SHAFT), 'Schakt'); const up = await ways.between(shown, a, b); const stairs = await ways.between(shown, a, b, ways.WIDTH, { lift: false });
      assert.deepEqual([up.level, up.lifts.used.map((l) => [l.name, l.from, l.to]), up.lifts.unknown, up.lifts.count], [0, [['Hiss 1', 'Plan 1', 'Plan 2']], [], 1], 'its form goes through both storeys'); assert.ok(up.length < stairs.length, `${up.length} ${stairs.length}`);
      assert.deepEqual([stairs.level, stairs.lifts.used, stairs.lifts.count], [3, [], 1], 'by the stair when the lift is not to be taken');
      const plain = await save(D.require('tests/house-fixture').house().text, 'Utan'); assert.deepEqual(short(await ways.escape(shown)), short(await ways.escape(plain)), 'the ways to the exit are those of the house without it');
      const only = await save(house(SHAFT, { stair: false }), 'Bara hiss'); assert.equal((await ways.between(only, a, b)).lifts.used.length, 1); const out = (await ways.escape(only)).rooms.filter((r) => r.storey === 'Plan 2'); assert.ok(out.length === 2 && out.every((r) => r.distance === null), 'no way out from above by lift alone: ' + JSON.stringify(short({ rooms: out })));
      const car = await save(house(CAR), 'Korg'); const unsure = await ways.between(car, a, b); assert.deepEqual([unsure.level, unsure.lifts.used, unsure.lifts.unknown.map((l) => [l.name, l.why])], [3, [], [['Hiss 1', 'storeys']]], 'a car on one storey tells nothing of the others');
      assert.deepEqual((await ways.between(car, a, { at: [7, 4], z: 0 })).lifts.unknown, [], 'on one storey it does not matter');
      const said = await ways.between(car, a, b, ways.WIDTH, { bytes: new TextEncoder().encode(house(CAR, {}, true)) }); assert.deepEqual([said.level, said.lifts.used.length, said.lifts.unknown.length], [0, 1, 0], 'referred to from the upper storey');
      const ask = async (/** @type {string} */ id, /** @type {any} */ more = {}) => { const r = await commands.run('analysis.way', Object.assign({ dataset: id, start: [6, 2.5, 0], end: [6, 2.5, 3] }, more)); assert.ok(r.ok, r.error); return r.result; }; const fact = (/** @type {any} */ r, /** @type {string} */ name) => r.facts.find((/** @type {any} */ f) => f.name === name).value;
      const told = await ask(shown); assert.deepEqual([told.status, told.rows.length, fact(told, 'lifts'), fact(told, 'stair_level_m')], ['done', 2, ['Hiss 1'], 0], told.summary); assert.ok(/Hiss 1/.test(told.summary));
      assert.deepEqual([fact(await ask(shown, { lift: false }), 'lifts'), (await ask(car)).untried.length], [[], 1]); assert.equal((await ask(shown, { start: [60, 60, 0] })).status, 'untried');
      const no = await commands.run('analysis.way', { dataset: shown, start: [1, 2], end: [1, 2, 3] }); assert.ok(!no.ok && /\[x, y, z\]/.test(no.error), no.error);
      return `${up.length} m by lift, ${stairs.length} m by stair`;
    } finally { ways.forget(); for (const id of kept) await datasets.remove(id).catch(() => {}); }
  }, 180000);

  test('lift: Gångvägar says when the way goes by a lift, and lets it be left out (P-3332)', async (assert) => {
    const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t; const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root);
    let meta = null; const $ = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel));
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root);
      meta = await D.require('io/import').run(new File([house(SHAFT)], 'hiss.ifc'), { format: 'model' }, null, 'Hisshuset'); await until(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === meta.id), 'the model listed');
      shell.store.set({ selectedId: meta.id }); shell.activate('bearbeta'); await until(() => $('.dm-model-host:not(.dm-model-plan) canvas.dm-model-canvas'), 'the model drawn', 60000); (await until(() => $('[data-model-ways-toggle] button'), 'Gångvägar')).click();
      await until(() => $('[data-ways-room]') && $('[data-model-plan]').getAttribute('data-model-plan-way'), 'the way out'); assert.ok(!$('[data-ways-lift]') && !$('[data-model-ways]').textContent.includes('Hiss 1'), 'no lift on the way to an exit');
      const press = async (/** @type {number[]} */ p) => { const view = await until(() => { const v = ($('.dm-model-plan-map') || {})._dmStorey; return v && v.tool() ? v : null; }, 'the plan with the pointer'); const at = view.pixelOf(p); view.tool().click(at[0], at[1], {}); };
      const storey = async (/** @type {number} */ z) => { await until(() => { const v = ($('.dm-model-plan-map') || {})._dmStorey; return v && Math.abs(v.frame.origin[2] - z) < 0.1; }, 'the storey at ' + z); };
      await storey(3); const mode = $('[data-ways-mode]'); mode.value = 'between'; mode.dispatchEvent(new Event('change')); (await until(() => $('[data-ways-place="a"] button'), 'the places')).click(); await until(() => $('[data-ways-place="a"][pressed="true"]'), 'pointing'); await press([6, 2.5]);
      await until(() => $('[data-ways-place="b"][pressed="true"]'), 'B follows on A'); const turn = (/** @type {string} */ v) => { const m = $('[data-ways-mode]'); m.value = v; m.dispatchEvent(new Event('change')); };
      // The other storey is opened by the way out, which passes it.
      turn('exit'); (await until(() => $('[data-ways-storey="Plan 1"] button'), 'the storeys of the way out')).click(); await storey(0); turn('between');
      (await until(() => $('[data-ways-place="b"] button'), 'the second place')).click(); await until(() => $('[data-ways-place="b"][pressed="true"]'), 'pointing again'); await press([6, 2.5]);
      await until(() => $('[data-ways-lift-how]'), 'said that it goes by lift'); const kv = $('[data-model-ways] dm-kv').textContent; assert.ok(kv.includes(t('ways.lift')) && kv.includes('Hiss 1') && !kv.includes(t('ways.level')), kv); await until(() => /(^|,)lift/.test($('[data-model-plan]').getAttribute('data-model-plan-way') || ''), 'the lift on the plan');
      const may = $('[data-ways-lift]'); assert.ok(may.checked); may.checked = false; may.dispatchEvent(new Event('change')); await until(() => $('[data-ways-lift]') && !$('[data-ways-lift-how]') && $('[data-model-ways] dm-kv'), 'without it'); assert.ok($('[data-model-ways] dm-kv').textContent.includes(t('ways.level')) && !$('[data-ways-lift]').checked, 'by the stair');
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); if (meta) await datasets.remove(meta.id).catch(() => {}); }
    return 'ok';
  }, 240000);
})();
