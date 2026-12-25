// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the electrical circuits (P-1612): analysis/electrical-load follows the cables from the boards, counts load, current and
 * voltage drop as counted by hand, holds them against breaker, cable and limits, says what is missing, and makes the steps; and the
 * tool Elgrupper in Analysera shows it. No network calls and no Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = async (/** @type {File} */ file) => (await D.require('io/import').run(file, { format: 'model' }, null, file.name)).id;
  const near = (/** @type {any} */ assert, /** @type {any} */ a, /** @type {number} */ b, /** @type {string} */ what) => assert.ok(typeof a === 'number' && Math.abs(a - b) < 1e-6 * Math.max(1e-3, Math.abs(b)), `${what}: ${a}, not ${b}`);
  const net = (/** @type {string} */ schema, more = {}) => D.require('tests/fixtures/electric-net').make(schema, more);
  const mod = async () => D.ensure(['draw'], () => D.require('analysis/electrical-load'));
  const given = (/** @type {any} */ e, more = {}) => Object.assign(e.empty(), { voltage: 230, temperature: 20, source: 'provet' }, more);
  const of = (/** @type {any} */ r, /** @type {string} */ name) => r.circuits.find((/** @type {any} */ k) => k.name === name);
  const drop = async (/** @type {string} */ id) => { await D.require('platform/storage/idb').deleteSetting('electric.' + id).catch(() => {}); await D.require('data/datasets').remove(id); };
  const COPPER = 1.7241e-8; const ALUMINIUM = COPPER / 0.61; const LINE = 3 * 230 * 230;

  for (const schema of ['IFC2X3', 'IFC4', 'IFC4X3_ADD2']) test(`electrical load: circuits, load, current and voltage drop as counted by hand in ${schema} (P-1612)`, async (assert) => {
    const e = await mod(); const m = net(schema); const id = await load(m.file()); const old = schema === 'IFC2X3';
    try {
      const got = await e.load(id); const r = e.count(got.net, got.said, given(e, { limit: 0.6 }), got.lengths);
      assert.deepEqual(r.circuits.map((/** @type {any} */ k) => [k.from.namn, k.name, k.phases, k.count, k.breaks]), [['EL1', 'Belysning hall', 1, 2, 10], ['EL1', 'F2', 1, 1, 16], ['EL1', 'F3', 3, 1, 25], ['EL2', 'F4', 3, 1, 10]], 'the breakers inside the boards begin the circuits, and the named one is the one its port is on');
      // 230 W after 20 m and 460 W after 30 m of 1.5 mm² copper, there and back on one phase.
      const hall = of(r, 'Belysning hall'); near(assert, hall.demand, 690, 'load'); near(assert, hall.current, 3, 'current'); near(assert, hall.volts, 2 * COPPER * (20 * 690 + 10 * 460) / 1.5e-6 / 230, 'drop in volts');
      assert.deepEqual([hall.to.namn, hall.length, hall.over, hall.group.name, hall.dropLeast], ['L2', 30, ['drop', 'limit'], 'Belysning hall', false], 'over the circuit\'s own 1.5 V and over 0.6 %, not over 10 A');
      // 6.9 kW on three phases: 30 m of 10 mm² aluminium to EL2, then 10 m of 2.5 mm² copper to the motor.
      const feeder = of(r, 'F3'); const motor = of(r, 'F4'); const first = ALUMINIUM * 30 / 1e-5 * 6900 / LINE; const second = COPPER * 10 / 2.5e-6 * 6900 / LINE;
      near(assert, feeder.demand, 6900, 'what EL2 draws'); near(assert, feeder.drop, first, 'the drop to EL2'); near(assert, motor.drop, second, 'from EL2 to the motor'); near(assert, motor.total, first + second, 'from the supply to the motor');
      near(assert, motor.current, old ? 10 : 12.5, 'with a power factor of 0.8 where the model has one'); assert.deepEqual([motor.over, motor.why], old ? [['limit'], ['factor']] : [['breaker', 'limit'], []], 'more than the breaker\'s 10 A');
      const outlet = of(r, 'F2'); assert.deepEqual([outlet.least, outlet.why.includes('load'), outlet.unknown.map((/** @type {any} */ x) => x.namn), outlet.drop, outlet.unprotected], [true, true, ['U1'], null, !old], 'an outlet that says no load; 16 A before a cable for 12');
      assert.deepEqual([r.loose.map((/** @type {any} */ x) => [x.namn, x.why]), r.strays, r.asked], [[['U2', 'loose']], [], []]);
      const el2 = r.boards.find((/** @type {any} */ b) => b.namn === 'EL2'); assert.deepEqual([el2.fed.namn, el2.lines, r.boards[0].least], ['EL1', { L1: 2300, L2: 2300, L3: 2300 }, true]);
      const with100 = of(e.count(got.net, got.said, given(e, { outlet: 100 }), got.lengths), 'F2'); near(assert, with100.demand, 100, 'the person\'s load for an outlet'); assert.equal(with100.least, false);
      const bare = e.count(got.net, got.said, e.empty(), got.lengths); assert.deepEqual([of(bare, 'F3').current, of(bare, 'F3').drop, of(bare, 'F3').why.includes('voltage')], [null, null, true], 'no voltage is assumed');
      const warm = of(e.count(got.net, got.said, given(e, { temperature: 70 }), got.lengths), 'F4'); near(assert, warm.drop, second * (1 + 0.00393 * 50), 'a warm conductor'); assert.equal(of(e.count(got.net, got.said, given(e, { temperature: null }), got.lengths), 'F4').dropLeast, true, 'at 20 degrees it is at least so much');
    } finally { await drop(id); }
    return 'ok';
  }, 60000);

  test('electrical load: the steps make the circuits that are missing and write the ports in the file\'s units (P-1612)', async (assert) => {
    const e = await mod(); const m = net('IFC4'); const id = await load(m.file());
    try {
      const got = await e.load(id); const r = e.count(got.net, got.said, given(e), got.lengths); const steps = e.groupSteps(r, (/** @type {string} */ from, /** @type {number} */ n) => `${from} grupp ${n}`);
      assert.deepEqual(steps.map((/** @type {any} */ s) => s.tool), ['set_group', 'create_group', 'set_group', 'create_group', 'set_group', 'create_group'], 'out of the system of the kind first, since an element is in one of a kind');
      assert.deepEqual(steps[1].args, { ifc_class: 'IfcDistributionCircuit', name: 'EL1 grupp 2', description: null, object_type: null, long_name: null, predefined_type: 'ELECTRICAL', ids: [m.ids.F2, m.ids.K3, m.ids.U1], parent: m.ids.system, spatial: null, origin_port: m.port.F2ut });
      assert.deepEqual([steps[0].args.ids, steps[0].args.id, steps[0].args.remove], [[m.ids.K3, m.ids.U1], m.ids.system, true]);
      const write = e.writeSteps(r); const at = (/** @type {number} */ p) => write.find((/** @type {any} */ s) => s.args.ids.includes(p));
      assert.deepEqual([at(m.port.K1a).args.pset, at(m.port.K1a).args.properties], ['Pset_DistributionPortTypeCable', [{ name: 'Current', value: { upper: 3, set_point: 3 } }, { name: 'Power', value: { upper: 0.69, set_point: 0.69 } }]], 'kilowatts, as the file has it');
      assert.deepEqual([at(m.port.K3a), at(m.port.M1a), at(m.port.K2b).args.properties[0].value.set_point], [undefined, undefined, 2], 'nothing unknown is written, and the motor keeps its own');
      const tools = D.require('ai/write-tools'); const cs = tools.create('el'); for (const s of [...steps, ...write]) assert.ok(tools.call(cs, s.tool, s.args).ok, JSON.stringify(s));
      assert.deepEqual([e.groupSteps(Object.assign({}, r, { schema: 'IFC2X3' }), () => 'x'), e.writeSteps(Object.assign({}, r, { schema: 'IFC2X3' }))], [[], []]);
    } finally { await drop(id); }
    return 'ok';
  }, 60000);

  test('electrical load: circuits without connections keep their load, and boards that may feed each other are not guessed (P-1612)', async (assert) => {
    const e = await mod(); const m = net('IFC4', { joined: false }); const id = await load(m.file());
    try {
      const got = await e.load(id); const r = e.count(got.net, got.said, given(e), got.lengths); const hall = of(r, 'Belysning hall');
      assert.deepEqual([r.circuits.length, hall.from, hall.demand, hall.why, hall.least, hall.drop], [1, null, 690, ['loose'], true, null], 'the load of its members, and no way to count a drop along');
      assert.deepEqual(r.loose.map((/** @type {any} */ x) => x.namn).sort(), ['M1', 'U1', 'U2']);
    } finally { await drop(id); }
    // Two boards joined by a cable whose ports say no way, and a ring.
    const networks = D.require('analysis/network-checks'); let k = 0; const node = (/** @type {string} */ typ, /** @type {string} */ namn) => ({ id: ++k, guid: 'g' + k, typ, namn });
    const A = node('IfcElectricDistributionBoard', 'A'); const B = node('IfcElectricDistributionBoard', 'B'); const K = node('IfcCableSegment', 'K'); const entities = /** @type {any[]} */ ([]); const ports = /** @type {Record<string, number>} */ ({});
    for (const [name, n] of /** @type {Array<[string, any]>} */ ([['A1', A], ['B1', B], ['Ka', K], ['Kb', K]])) { ports[name] = ++k; entities.push({ id: k, typ: 'IFCDISTRIBUTIONPORT', args: ['p' + k, null, name, null, null, null, null, { e: 'NOTDEFINED' }, { e: 'CABLE' }, null] }, { id: ++k, typ: 'IFCRELCONNECTSPORTTOELEMENT', args: [null, null, null, null, { r: ports[name] }, { r: n.id }] }); }
    for (const [a, b] of [['A1', 'Ka'], ['Kb', 'B1']]) entities.push({ id: ++k, typ: 'IFCRELCONNECTSPORTS', args: [null, null, null, null, { r: ports[a] }, { r: ports[b] }, null] });
    const r = e.count(networks.networkOf([A, B, K], entities), { ports: new Map(), parts: new Map(), systems: new Map(), unit: { power: 1, current: 1 }, schema: 'IFC4' }, given(e));
    assert.deepEqual([r.circuits.length, r.circuits[0].why.includes('direction'), r.circuits[0].least, r.boards.every((/** @type {any} */ b) => !b.fed), e.groupSteps(r, () => 'x')], [1, true, true, true, []], JSON.stringify(r.circuits));
    return 'ok';
  }, 60000);

  test('electrical load: a cable that lacks only its area is asked for that alone, when its conductors say what they are made of (J168)', async (assert) => {
    const e = await mod(); const m = net('IFC4'); const text = m.text.replace("'CrossSectionalArea',$,IFCAREAMEASURE(10.0E-6)", "'OuterDiameter',$,IFCAREAMEASURE(10.0E-6)"); assert.ok(text !== m.text);
    const id = await load(new File([text], 'utan-area.ifc'));
    try {
      const got = await e.load(id); const asked = (/** @type {any} */ c) => e.count(got.net, got.said, c, got.lengths);
      assert.deepEqual(asked(given(e)).asked.map((/** @type {any} */ a) => [a.key, a.area, a.metal]), [['Typ K4', true, false]], 'aluminium by the conductor');
      near(assert, of(asked(given(e, { cables: { 'Typ K4': { area: 10, metal: '' } } })), 'F3').drop, ALUMINIUM * 30 / 1e-5 * 6900 / LINE, 'the drop with the area given');
    } finally { await drop(id); }
    return 'ok';
  }, 60000);

  test('electrical load: an IFC2X3 cable without an area takes its material from the model, and is asked for the area alone', async (assert) => {
    const e = await mod(); const m = net('IFC2X3'); const text = m.text.replace("'CrossSectionalArea',$,IFCAREAMEASURE(10.0E-6)", "'OuterDiameter',$,IFCAREAMEASURE(10.0E-6)"); assert.ok(text !== m.text);
    for (const [name, words, metal] of /** @type {Array<[string, string, boolean]>} */ ([['aluminium', text, false], ['pvc', text.replace("IFCMATERIAL('Aluminium')", "IFCMATERIAL('PVC')"), true]])) {
      const id = await load(new File([words], `utan-area-${name}.ifc`));
      try {
        const got = await e.load(id); const asked = (/** @type {any} */ c) => e.count(got.net, got.said, c, got.lengths);
        assert.deepEqual(asked(given(e)).asked.map((/** @type {any} */ a) => [a.key, a.area, a.metal]), [['Typ K4', true, metal]], name);
        if (!metal) near(assert, of(asked(given(e, { cables: { 'Typ K4': { area: 10, metal: '' } } })), 'F3').drop, ALUMINIUM * 30 / 1e-5 * 6900 / LINE, 'the drop with the area given');
      } finally { await drop(id); }
    }
    return 'ok';
  }, 60000);

  test('electrical load: the cables whose conductor the model does not say are asked for in the panel, and the answer is kept and reckoned with (P-2097)', async (assert) => {
    const e = await mod(); await D.ensure(['analysera'], () => true); const m = net('IFC2X3'); const id = await load(new File([m.text.replace("'CrossSectionalArea',$,IFCAREAMEASURE(10.0E-6)", "'OuterDiameter',$,IFCAREAMEASURE(10.0E-6)").replace("IFCMATERIAL('Aluminium')", "IFCMATERIAL('PVC')")], 'utan-ledare.ifc')); const host = document.createElement('div'); document.body.append(host);
    const { t } = D.require('ui/i18n'); const q = (/** @type {string} */ s) => /** @type {any} */ (host.querySelector(s));
    try {
      const ds = await D.require('data/datasets').get(id); const ctx = { ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast }, store: null, shell: null };
      const show = () => D.require('ui/analysis/electric-panel').show(ctx, ds, host, { isCurrent: () => true, save: () => {}, mark: () => {} }); await show();
      const asked = q('[data-elload-asked="1"]'); assert.equal(asked.getAttribute('heading'), t('elload.asked')); assert.ok(asked.details.open && asked.textContent.includes('Typ K4'), 'open while it waits for an answer: ' + asked.textContent);
      const set = (/** @type {string} */ s, /** @type {string} */ v) => { const el = q(s); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      set('[data-elload-area]', '0'); assert.equal(q('[data-elload-area]').value, '', 'no area of nothing'); set('[data-elload-area]', '10'); set('[data-elload-metal]', 'aluminium'); assert.ok(q('[data-elload-asked]') === asked, 'the fields stay while the person writes');
      assert.deepEqual((await e.choice(id)).cables['Typ K4'], { area: 10, metal: 'aluminium' }); asked.summaryEl.click(); assert.ok(!asked.details.open, 'folded by its heading');
      host.textContent = ''; await show(); assert.ok(!q('[data-elload-asked]').details.open && q('[data-elload-area]').value === '10' && q('[data-elload-metal]').value === 'aluminium', 'answered: folded the next time, with the answer in it'); q('[data-elload-asked]').summaryEl.click(); assert.ok(q('[data-elload-asked]').details.open);
    } finally { host.remove(); await drop(id); }
    return 'ok';
  }, 60000);

  test('electrical load: the tool in Analysera lists the circuits, takes what is missing and hands the steps to Ändringar (P-1612)', async (assert) => {
    const e = await mod(); await D.ensure(['analysera'], () => true); const m = net('IFC4'); const id = await load(m.file()); const host = document.createElement('div'); document.body.append(host);
    const q = (/** @type {string} */ s) => /** @type {any} */ (host.querySelector(s)); const { t } = D.require('ui/i18n'); const openIn = D.require('data/open-in'); const open = openIn.open; let handed = /** @type {any} */ (null); const saved = /** @type {any[]} */ ([]); const marked = /** @type {any[]} */ ([]);
    const type = (/** @type {string} */ s, /** @type {string} */ v) => { const el = q(s); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    try {
      openIn.open = (/** @type {any} */ _c, /** @type {any} */ _id, /** @type {any} */ x) => { handed = x; };
      const ds = await D.require('data/datasets').get(id); const ctx = { ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast }, store: null, shell: null };
      await D.require('ui/analysis/electric-panel').show(ctx, ds, host, { isCurrent: () => true, save: (/** @type {any} */ x) => saved.push(x), mark: (/** @type {any} */ ...x) => marked.push(x) });
      assert.deepEqual([q('[data-elload-counts]').getAttribute('data-elload-counts'), host.querySelectorAll('[data-elload-board]').length], ['4,0,4,3,1', 2], host.textContent || ''); assert.ok(host.textContent && host.textContent.includes(t('elload.why.voltage').slice(1)));
      type('[data-elload-voltage]', '230'); type('[data-elload-outlet]', '100'); type('[data-elload-temperature]', '20'); assert.ok(q('[data-elload-unsourced]') && !q('[data-elload-cold]'), 'a figure without its source is said'); type('[data-elload-source]', 'Rambeskrivningen'); type('[data-elload-limit]', '4');
      assert.equal(q('[data-elload-counts]').getAttribute('data-elload-counts'), '4,2,0,3,1', host.textContent || ''); assert.ok(!q('[data-elload-unsourced]') && !q('[data-elload-unjudged]'));
      assert.deepEqual([(await e.choice(id)).voltage, (await e.choice(id)).source], [230, 'Rambeskrivningen']); q('[data-elload-mark-loose]').click(); assert.deepEqual(marked[0][0], [m.ids.U2]);
      q('[data-elload-make]').click(); assert.ok(handed.openModelAi.steps.some((/** @type {any} */ s) => s.args.name === t('elload.groupname', { from: 'EL1', n: 2 })), JSON.stringify(handed)); q('[data-elload-write]').click(); assert.ok(handed.openModelAi.steps.every((/** @type {any} */ s) => s.tool === 'set_properties'));
      q('[data-elload-save]').click(); assert.deepEqual([saved[0].rows.length, saved[0].columns.length, saved[0].rows[0].slice(0, 9)], [4, 13, ['EL1', 'Belysning hall', t('elload.phase.1'), 10, 'Typ K1', 1.5, 30, 2, 690]]);
    } finally { openIn.open = open; host.remove(); await drop(id); }
    const plain = await load(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 })); try { assert.equal(await e.load(plain), null, 'a house without electricity'); } finally { await D.require('data/datasets').remove(plain); }
    return 'ok';
  }, 60000);
})();
