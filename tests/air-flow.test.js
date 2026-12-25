// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the air flow and velocity in ducts (P-1610): analysis/air-flow adds up what the terminals are designed for, read at IFC's own
 * places and in the file's units, holds the velocity against the highest one, says what cannot be counted and why, and writes the ports
 * in the file's units; and the tool Luftflöde in Analysera shows it. No network calls and no Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 20000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const load = async (/** @type {File} */ file) => (await D.require('io/import').run(file, { format: 'model' }, null, file.name)).id;
  const near = (/** @type {any} */ assert, /** @type {any} */ a, /** @type {number} */ b, /** @type {string} */ what) => assert.ok(typeof a === 'number' && Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${what}: ${a}, not ${b}`);

  const start = (/** @type {string} */ name) => D.require('tests/fixtures/flow-net').start(name);
  /** A unit that feeds two diffusers, 180 and 108 m³/h, and a fan that draws 90 from a grille; the mains duct holds an old value. */
  function house() {
    const n = start('luft.ifc');
    n.part('Aggregat', 'IFCUNITARYEQUIPMENT', 'AIRHANDLER', '>ut'); n.part('K1', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', '<a >b'); n.part('T', 'IFCDUCTFITTING', 'JUNCTION', '<a >b >c');
    n.part('K2', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', '<a >b'); n.part('K3', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', '-a -b'); n.part('Don1', 'IFCAIRTERMINAL', 'DIFFUSER', '<a'); n.part('Don2', 'IFCAIRTERMINAL', 'DIFFUSER', '<a');
    n.part('Galler', 'IFCAIRTERMINAL', 'GRILLE', '>a'); n.part('F1', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', '-a -b'); n.part('Flakt', 'IFCFAN', '', '<a');
    n.joins('Aggregatut-K1a K1b-Ta Tb-K2a K2b-Don1a Tc-K3a K3b-Don2a Gallera-F1a F1b-Flakta');
    n.design('Don1', 180); n.says('Don1a', { flow: 200 }); n.says('Don2a', { flow: 108 }); n.design('Galler', 90);
    n.round('K1', 0.2, 0.003); n.says('K2a', { NominalWidth: 0.2, NominalHeight: 0.1 }); n.says('K1a', { flow: 250 });
    const v = 'IFCVOLUMETRICFLOWRATEMEASURE(72.)'; n.m.add(`IFCRELDEFINESBYTYPE('${n.m.G()}',$,$,$,(#${n.ids.Flakt}),#${n.m.add(`IFCFANTYPE('${n.m.G()}',$,'Fläkt',$,$,(#${n.m.add(`IFCPROPERTYSET('${n.m.G()}',$,'Pset_FanTypeCommon',$,(#${n.m.add(`IFCPROPERTYSINGLEVALUE('NominalAirFlowRate',$,${v},$)`)}))`)}),$,$,$,.NOTDEFINED.)`)})`);
    n.system('LB01', 2.6); return n;
  }
  const mod = async () => D.ensure(['draw'], () => D.require('analysis/air-flow'));
  const inner = Math.PI * 0.194 ** 2 / 4;

  test('air flow: added up from the terminals to the unit, in the file\'s units, with the velocity inside the duct (P-1610)', async (assert) => {
    const air = await mod(); const n = house(); const id = await load(n.file());
    try {
      const r = await air.read(id); const duct = (/** @type {string} */ key) => r.ducts.find((/** @type {any} */ x) => x.id === n.ids[key]);
      for (const [key, v] of [['K1', 0.08], ['K2', 0.05], ['K3', 0.03], ['F1', 0.025]]) near(assert, duct(key).flow, Number(v), String(key));
      near(assert, duct('K1').velocity, 0.08 / inner, 'inside the wall'); near(assert, duct('K2').velocity, 2.5, 'of the port\'s own size');
      assert.deepEqual([duct('K1').inner, duct('K2').inner, duct('K3').velocity, duct('K3').area], [true, false, null, null], 'a duct without a size has a flow and no velocity');
      assert.deepEqual([r.ducts.filter((/** @type {any} */ x) => x.over).map((/** @type {any} */ x) => x.id), duct('K1').limit, r.ducts[0].id, r.limits], [[n.ids.K1], 2.6, n.ids.K1, [{ name: 'LB01', velocity: 2.6 }]], 'the system\'s own highest velocity, the fastest first');
      const unit = (/** @type {string} */ key) => r.units.find((/** @type {any} */ x) => x.id === n.ids[key]); near(assert, unit('Aggregat').out, 0.08, 'out of the unit'); near(assert, unit('Flakt').into, 0.025, 'into the fan');
      assert.deepEqual([unit('Aggregat').over, unit('Flakt').over, r.units.length], [false, true, 2], 'the fan carries more than its type\'s nominal 72 m³/h');
      assert.deepEqual(r.terminals.map((/** @type {any} */ x) => [x.namn, x.from, x.why, x.other === null ? null : Math.round(x.other * 3600)]), [['Don1', 'terminal', '', 200], ['Don2', 'port', '', null], ['Galler', 'terminal', '', null]], 'the terminal\'s own flow before its port\'s');
      assert.deepEqual([r.stale, r.unfit, r.uneven, r.against], [1, 0, [], []], JSON.stringify([r.stale, r.uneven, r.against]));
      const steps = air.stepsOf(r); const of = (/** @type {string} */ key) => steps.find((/** @type {any} */ s) => s.args.ids.includes(n.port[key])); const D6 = (/** @type {number} */ v) => Number(v.toPrecision(6));
      assert.deepEqual([of('K1a').tool, of('K1a').args], ['set_properties', { ids: [n.port.K1a, n.port.K1b], pset: 'Pset_DistributionPortTypeDuct', properties: [{ name: 'VolumetricFlowRate', value: { set_point: 288 } }, { name: 'Velocity', value: { set_point: D6(0.08 / inner) } }] }], 'cubic metres per hour, as the file has it');
      assert.deepEqual([of('K3a').args.properties.map((/** @type {any} */ p) => p.name), of('Don1a'), of('Don2a')], [['VolumetricFlowRate'], undefined, undefined], 'no velocity without a size, and what was given at the terminals stays');
      const mine = await air.read(id, 3); assert.deepEqual([mine.ducts.filter((/** @type {any} */ x) => x.over).length, mine.ducts[0].limit], [0, 3], 'the person\'s own goes before the system\'s');
      assert.equal(air.stepsOf(Object.assign({}, r, { schema: 'IFC2X3' })).length, 0, 'IFC2X3 has no such place');
    } finally { await D.require('data/datasets').remove(id); }
    return 'ok';
  }, 60000);

  test('air flow: what cannot be counted is said with its reason, never assumed (P-1610)', async (assert) => {
    const air = await mod(); const n = start('luft-saknas.ifc'); const duct = (/** @type {string} */ key, ports = '<a >b') => n.part(key, 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', ports); const tee = (/** @type {string} */ key, ports = '<a >b >c') => n.part(key, 'IFCDUCTFITTING', 'JUNCTION', ports);
    const unit = (/** @type {string} */ key) => n.part(key, 'IFCUNITARYEQUIPMENT', 'AIRHANDLER', '>ut'); const don = (/** @type {string} */ key, /** @type {number|null} */ v, ports = '<a') => { n.part(key, 'IFCAIRTERMINAL', 'DIFFUSER', ports); if (v !== null) n.design(key, v); };
    // One of two diffusers says nothing of its flow but what is the most: the other's duct is known, and the mains is not.
    unit('A1'); duct('A2'); tee('A3'); duct('A4'); duct('A5'); don('A6', 36); don('A7', null); n.says('A7a', { most: 500 }); n.joins('A1ut-A2a A2b-A3a A3b-A4a A4b-A6a A3c-A5a A5b-A7a');
    // An end that is open, and one closed by a fitting that says so.
    unit('B1'); tee('B2'); don('B3', 36); duct('B4'); n.joins('B1ut-B2a B2b-B3a B2c-B4a');
    unit('C1'); tee('C2'); don('C3', 36); duct('C4'); n.part('C5', 'IFCDUCTFITTING', 'OBSTRUCTION', '<a'); duct('C6'); n.joins('C1ut-C6a C6b-C2a C2b-C3a C2c-C4a C4b-C5a');
    // A ring, a flow without a way, a diffuser by itself, and two that blow at each other.
    unit('D1'); tee('D2'); duct('D3'); duct('D4'); tee('D5', '<a <b >c'); don('D6', 36); n.joins('D1ut-D2a D2b-D3a D2c-D4a D3b-D5a D4b-D5b D5c-D6a');
    duct('E1', '-a -b'); don('E2', 36, '-a'); unit('E3'); n.joins('E2a-E1b'); don('F1', 36);
    duct('G1', '-a -b'); don('G2', 36); don('G3', 72); n.joins('G2a-G1a G1b-G3a');
    const id = await load(n.file());
    try {
      const r = await air.read(id); const of = (/** @type {string} */ key) => { const x = r.ducts.find((/** @type {any} */ d) => d.id === n.ids[key]); return x.flow === null ? x.why.join() : Math.round(x.flow * 3600); };
      assert.deepEqual(['A2', 'A4', 'A5', 'B4', 'C4', 'C6', 'D3', 'D4', 'E1', 'G1'].map((k) => [k, of(k)]), [['A2', 'noflow'], ['A4', 36], ['A5', 'noflow'], ['B4', 'open'], ['C4', 0], ['C6', 36], ['D3', 'ring'], ['D4', 'ring'], ['E1', 'direction,open'], ['G1', 'uneven']], JSON.stringify(r.ducts));
      const a1 = r.units.find((/** @type {any} */ x) => x.id === n.ids.A1); assert.deepEqual([a1.out, a1.why], [null, ['noflow']], 'the unit\'s flow is not the part that is known');
      assert.deepEqual(r.terminals.filter((/** @type {any} */ x) => x.why).map((/** @type {any} */ x) => [x.namn, x.why]), [['A7', 'noflow'], ['E2', 'direction'], ['F1', 'loose']], 'a bound is no design flow');
      assert.deepEqual(r.uneven.map((/** @type {any} */ x) => [x.namn, Math.round(x.by * 3600)]), [['G1', 108]]);
      assert.ok(r.ducts.every((/** @type {any} */ x) => x.limit === null && !x.over), 'no highest velocity, no judgement');
      const steps = air.stepsOf(r); assert.ok(!steps.some((/** @type {any} */ s) => [n.port.A2a, n.port.A5a, n.port.D3a].some((p) => s.args.ids.includes(p))), 'nothing unknown is written');
    } finally { await D.require('data/datasets').remove(id); }
    const plain = await load(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 })); try { assert.equal(await air.read(plain), null, 'a house without ducts'); } finally { await D.require('data/datasets').remove(plain); }
    return 'ok';
  }, 60000);

  test('air flow: the tool in Analysera shows the ducts, takes the highest velocity and hands the values to Ändringar (P-1610)', async (assert) => {
    const air = await mod(); await D.ensure(['analysera'], () => true); const n = house(); const id = await load(n.file()); const host = document.createElement('div'); document.body.append(host);
    const q = (/** @type {string} */ s) => /** @type {any} */ (host.querySelector(s)); const { t } = D.require('ui/i18n'); const openIn = D.require('data/open-in'); const open = openIn.open; let handed = /** @type {any} */ (null); const saved = /** @type {any[]} */ ([]); const marked = /** @type {any[]} */ ([]);
    try {
      openIn.open = (/** @type {any} */ _c, /** @type {any} */ _id, /** @type {any} */ x) => { handed = x; };
      const ds = await D.require('data/datasets').get(id); const ctx = { ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast }, store: null, shell: null };
      await D.require('ui/analysis/air-panel').show(ctx, ds, host, { isCurrent: () => true, save: (/** @type {any} */ x) => saved.push(x), mark: (/** @type {any} */ ...x) => marked.push(x) });
      assert.deepEqual([q('[data-air-counts]').getAttribute('data-air-counts'), q('[data-air-ducts] tbody tr').getAttribute('data-air-duct'), !!q('[data-air-own]'), !!q('[data-air-stale]')], ['4,4,1,0,2', String(n.ids.K1), true, true], host.textContent || '');
      assert.deepEqual(Array.from(q('[data-air-counts]').children, (/** @type {any} */ x) => x.getAttribute('kind')).slice(0, 2), [null, 'warn'], 'not green while two ducts have no velocity');
      assert.ok(q(`[data-air-duct="${n.ids.K1}"]`).textContent.includes(t('airflow.over')) && q(`[data-air-unit="${n.ids.Flakt}"]`).textContent.includes(t('airflow.overnominal')));
      q('[data-air-mark-differs]').click(); assert.deepEqual(marked, [[[n.ids.Don1], t('airflow.differs')]]);
      const field = q('[data-air-velocity]'); field.value = '3'; field.dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => q('[data-air-counts]').getAttribute('data-air-counts') === '4,4,0,0,2', 20000, 'counted against 3 m/s');
      assert.ok(q('[data-air-unsourced]'), 'a figure without its source is said'); const from = q('[data-air-source]'); from.value = 'Rumsfunktionsprogrammet'; from.dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => !q('[data-air-unsourced]'), 20000, 'the source');
      assert.deepEqual(await air.choice(id), { velocity: 3, source: 'Rumsfunktionsprogrammet' });
      q('[data-air-write]').click(); assert.ok(handed && handed.openModelAi.mode === 'change' && handed.openModelAi.steps.every((/** @type {any} */ s) => s.tool === 'set_properties'), JSON.stringify(handed));
      const tools = D.require('ai/write-tools'); const cs = tools.create('luft'); for (const s of handed.openModelAi.steps) assert.ok(tools.call(cs, s.tool, s.args).ok, JSON.stringify(s));
      q('[data-air-save]').click(); assert.deepEqual([saved[0].rows.length, saved[0].columns.length, saved[0].rows[0][0]], [4, 7, 'K1']);
    } finally { openIn.open = open; host.remove(); await D.require('platform/storage/idb').deleteSetting('air-flow.' + id).catch(() => {}); await D.require('data/datasets').remove(id); }
    return 'ok';
  }, 60000);
})();
