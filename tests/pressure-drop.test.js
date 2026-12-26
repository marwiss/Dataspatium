// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the pressure drop, the worst way, the throttling and the proposed sizes (P-1611): analysis/pressure-core and
 * analysis/pressure-drop against answers counted by hand, written out where they are used, for air and for water; what is not known is said
 * and the sum is "at least"; a ring and IFC2X3 give no answer; and the tool Tryckfall in Analysera. No network calls and no Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(/** @type {() => any} */ fn, timeoutMs = 20000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const load = async (/** @type {File} */ file) => (await D.require('io/import').run(file, { format: 'model' }, null, file.name)).id;
  const near = (/** @type {any} */ assert, /** @type {any} */ a, /** @type {number} */ b, /** @type {string} */ what, share = 2e-3) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= share * Math.max(1e-9, Math.abs(b)), `${what}: ${a}, not ${b}`);
  const mod = async () => D.ensure(['draw'], () => D.require('analysis/pressure-drop'));
  /** Air of 1.2 kg/m³ and 15 mm²/s in ducts of 0.15 mm roughness: round figures to count by hand with. */
  const given = (/** @type {any} */ p, more = {}) => Object.assign(p.empty(), { density: 1.2, viscosity: 15, fluidSource: 'provet', rough: 0.15, roughSource: 'provet' }, more);
  /** The names of the parts. @param {any[]} list */ const names = (list) => list.map((x) => x.namn);

  /** A unit, a mains of 10 m and a tee with 5 m straight on to one diffuser and 20 m to the side to another, 180 m³/h each. @param {string} name @param {string} mains the unit's and the tee's own size, '' for none */
  function fork(name, mains = '') {
    const n = D.require('tests/fixtures/flow-net').start(name); const duct = n.type('200x100', [0.2, 0.1]); n.type('300x100', [0.3, 0.1]); n.type('400x200', [0.4, 0.2]);
    n.part('Aggregat', 'IFCUNITARYEQUIPMENT', 'AIRHANDLER', '>ut'); n.run('K1', duct, [0, 0, 0], 10); n.part('T', 'IFCDUCTFITTING', 'JUNCTION', '<a >b >c', { a: [10, 0, 0], b: [10.4, 0, 0], c: [10.2, 0.2, 0] });
    n.run('K2', duct, [10.4, 0, 0], 5); n.run('K3', duct, [10.2, 0.2, 0], 20); n.part('Don1', 'IFCAIRTERMINAL', 'DIFFUSER', '<a'); n.part('Don2', 'IFCAIRTERMINAL', 'DIFFUSER', '<a');
    n.joins('Aggregatut-K1a K1b-Ta Tb-K2a K2b-Don1a Tc-K3a K3b-Don2a'); n.design('Don1', 180); n.design('Don2', 180);
    if (mains) { const [w, h] = mains.split('x').map((x) => Number(x) / 1000); n.says('Aggregatut', { NominalWidth: w, NominalHeight: h }); n.says('Ta', { NominalWidth: w, NominalHeight: h }); }
    n.system('LB01', null); return n;
  }
  /** What the person says of the tee's two sides and the diffusers. */
  const LOSSES = { 'IFCDUCTFITTING|JUNCTION||straight': { value: 0.5, source: 'provet' }, 'IFCDUCTFITTING|JUNCTION||branch': { value: 1, source: 'provet' }, 'IFCAIRTERMINAL|DIFFUSER||': { value: 20, source: 'provet' } };

  test('pressure drop: the formulas against figures counted by hand, and the fluids at a temperature (P-1611)', async (assert) => {
    await mod(); const core = D.require('analysis/pressure-core');
    // Water of 1000 kg/m³ and 1 mm²/s at 0.1 m/s in 20 mm: Re = 0.1 · 0.02 / 1e-6 = 2000, f = 64/2000 = 0.032, 0.032/0.02 · 1000 · 0.01/2 = 8 Pa/m.
    const pipe = { area: Math.PI * 0.02 ** 2 / 4, d: 0.02 }; near(assert, core.perMetre(0.1 * pipe.area, pipe, 1e-4, { density: 1000, viscosity: 1e-6 }), 8, 'laminar', 1e-9);
    // Air at 5 m/s in 200 × 100: D = 2 · 0.2 · 0.1 / 0.3 = 0.13333, Re = 44444, k/D = 0.001125; 1/√f = −2 log(0.001125/3.7 + 2.51 · 6.357/44444) = 6.357, f = 0.02475, and 0.02475/0.13333 · 1.2 · 25/2 = 2.784 Pa/m.
    near(assert, core.perMetre(0.1, { area: 0.02, d: 0.4 / 3 }, 1.5e-4, { density: 1.2, viscosity: 1.5e-5 }), 2.784, 'turbulent');
    const f = core.frictionOf(44444, 0.001125); near(assert, 1 / Math.sqrt(f), -2 * Math.log10(0.001125 / 3.7 + 2.51 / (44444 * Math.sqrt(f))), 'Colebrook-White holds', 1e-9);
    // 101325 / (287.05 · 293.15) = 1.2041 kg/m³; water at 20 °C is 998.2 kg/m³ and 1.00 mm²/s.
    const air = core.fluidOf('air', 20); near(assert, air.density, 1.2041, 'air'); near(assert, air.viscosity, 1.506e-5, 'its viscosity', 0.01); const water = core.fluidOf('water', 20); near(assert, water.density, 998.2, 'water'); near(assert, water.viscosity, 1.004e-6, 'its viscosity', 0.01);
    assert.deepEqual([core.fluidOf('water', 120), core.fluidOf('air', /** @type {any} */ (null)), core.curveAt([[1, 10], [3, 30]], 2), core.curveAt([[1, 10], [3, 30]], 4)], [null, null, 20, null], 'outside what is known there is no answer');
    const p = await mod(); assert.deepEqual(p.sizesOf('160; 12,7 200x100, abc'), { list: [{ w: 0.16, h: 0.16, round: true }, { w: 0.0127, h: 0.0127, round: true }, { w: 0.2, h: 0.1, round: false }], unread: ['abc'] });
    return 'ok';
  });

  test('pressure drop: the worst way for air and what is left to throttle, by hand (P-1611)', async (assert) => {
    const p = await mod(); const n = fork('tryck.ifc'); const id = await load(n.file());
    try {
      const m = await p.load(id); const r = p.count(m.net, m.said, 'air', given(p, { losses: LOSSES }), m.more);
      // The mains, 5 m/s: 10 m · 2.784 = 27.84. The branches, 2.5 m/s: Re 22222, f 0.02765, 0.02765/0.13333 · 1.2 · 6.25/2 = 0.7775 Pa/m, so 3.888 and 15.55. The tee: ρv²/2 = 3.75, · 0.5 = 1.875 and · 1 = 3.75. A diffuser: 20.
      // Don1: 27.84 + 1.875 + 3.888 + 20 = 53.60. Don2: 27.84 + 3.75 + 15.55 + 20 = 67.14, the worst. Left on Don1's side: 13.54.
      const [g] = r.roots; assert.deepEqual([r.roots.length, g.root.namn, g.sure, g.least, names(g.paths), r.missing.length, r.apart.length], [1, 'Aggregat', true, false, ['Don2', 'Don1'], 0, 0]);
      near(assert, g.total, 67.14, 'the worst way'); near(assert, g.paths[1].total, 53.60, 'the other'); near(assert, g.paths[1].left, 13.54, 'left', 5e-3);
      assert.deepEqual([g.branches.length, g.branches[0].namn, g.branches[0].to.namn, g.branches[0].ends], [1, 'T', 'K2', 1]); near(assert, g.branches[0].throttle, 13.54, 'to throttle', 5e-3);
      assert.deepEqual(names(g.paths[0].parts), ['Don2', 'K3', 'T', 'K1'], 'the parts on the way');
      // Without the loss factor of the branch the sum is the least it can be, and which way is the worst is not certain.
      const { 'IFCDUCTFITTING|JUNCTION||branch': _gone, ...some } = LOSSES; const left = p.count(m.net, m.said, 'air', given(p, { losses: some }), m.more); const [h] = left.roots; const don2 = h.paths.find((/** @type {any} */ x) => x.namn === 'Don2');
      near(assert, don2.total, 63.39, 'without the tee\'s 3.75'); assert.deepEqual([h.sure, h.least, don2.missing, left.missing.map((/** @type {any} */ x) => [x.namn, x.why])], [false, true, 1, [['T', 'loss']]], 'said, not counted as nought');
      assert.deepEqual(left.asked.map((/** @type {any} */ a) => [a.typ, a.side, a.factor, a.ids.length]), [['IfcAirTerminal', '', false, 2], ['IfcDuctFitting', 'straight', true, 1], ['IfcDuctFitting', 'branch', true, 1]], 'what the person is asked for');
      const bare = p.count(m.net, m.said, 'air', p.empty(), m.more); assert.ok(bare.fluid === null && bare.missing.every((/** @type {any} */ x) => x.why === 'fluid') && bare.roots[0].total === 0 && bare.roots[0].least, 'without a temperature nothing is counted');
      const dry = p.count(m.net, m.said, 'air', given(p, { rough: null, losses: LOSSES }), m.more); assert.deepEqual(Array.from(new Set(dry.missing.map((/** @type {any} */ x) => x.why))), ['rough']);
      const water = p.count(m.net, m.said, 'water', given(p), m.more); assert.deepEqual([water.roots.length, water.runs.length], [0, 0], 'the ducts are no pipes');
    } finally { await D.require('data/datasets').remove(id); }
    return 'ok';
  }, 60000);

  test('pressure drop: a ring and a file of IFC2X3 have no answer, and it is said (P-1611)', async (assert) => {
    const p = await mod(); const n = D.require('tests/fixtures/flow-net').start('tryck-ring.ifc'); const duct = n.type('d', [0.2, 0.1]);
    n.part('Aggregat', 'IFCUNITARYEQUIPMENT', 'AIRHANDLER', '>ut'); n.part('T1', 'IFCDUCTFITTING', 'JUNCTION', '<a >b >c'); n.run('R1', duct, [0, 0, 0], 5); n.run('R2', duct, [0, 1, 0], 5); n.part('T2', 'IFCDUCTFITTING', 'JUNCTION', '<a <b >c'); n.part('Don', 'IFCAIRTERMINAL', 'DIFFUSER', '<a');
    n.joins('Aggregatut-T1a T1b-R1a T1c-R2a R1b-T2a R2b-T2b T2c-Dona'); n.design('Don', 180); const id = await load(n.file());
    try { const m = await p.load(id); const r = p.count(m.net, m.said, 'air', given(p, { losses: LOSSES }), m.more); assert.deepEqual([r.roots.length, r.apart.map((/** @type {any} */ x) => [x.namn, x.why]), r.runs.map((/** @type {any} */ x) => [x.flow, x.why.join()])], [0, [['Don', ['ring']]], [[null, 'ring'], [null, 'ring']]]); } finally { await D.require('data/datasets').remove(id); }
    // IFC2X3: general classes, ports without a kind and no place for the flow.
    const o = D.require('tests/fixtures/small-ifc').start({ name: 'gammal.ifc' }); const port = (/** @type {string} */ flow) => o.add(`IFCDISTRIBUTIONPORT('${o.G()}',$,'p',$,$,$,$,.${flow}.)`); const part = (/** @type {string} */ cls, /** @type {number[]} */ list) => { const x = o.add(`${cls}('${o.G()}',$,'${cls}',$,$,#${o.place()},$,$)`); for (const q of list) o.add(`IFCRELCONNECTSPORTTOELEMENT('${o.G()}',$,$,$,#${q},#${x})`); return x; };
    const [a, b, c, d] = ['SOURCE', 'SINK', 'SOURCE', 'SINK'].map(port); const all = [part('IFCFLOWMOVINGDEVICE', [a]), part('IFCFLOWSEGMENT', [b, c]), part('IFCFLOWTERMINAL', [d])]; for (const [x, y] of [[a, b], [c, d]]) o.add(`IFCRELCONNECTSPORTS('${o.G()}',$,$,$,#${x},#${y},$)`); o.contain(o.storeys[0], all);
    const old = await load(new File([o.text().replace("FILE_SCHEMA(('IFC4'))", "FILE_SCHEMA(('IFC2X3'))")], 'gammal.ifc'));
    try { const m = await p.load(old); const r = p.count(m.net, m.said, 'air', given(p), m.more); assert.deepEqual([r.schema, r.roots.length], ['IFC2X3', 0]); } finally { await D.require('data/datasets').remove(old); }
    return 'ok';
  }, 60000);

  test('pressure drop: water round a circuit with a pump, a valve, a boiler and a radiator, by hand (P-1611)', async (assert) => {
    const p = await mod(); const n = D.require('tests/fixtures/flow-net').start('varme.ifc', { water: true }); const pipe = n.type('22', [0.022], 0.001); const flow = 0.1 * Math.PI * 0.02 ** 2 / 4 * 3600;
    n.part('Pump', 'IFCPUMP', 'CIRCULATOR', '<in >ut'); n.run('Fram', pipe, [0, 0, 0], 10); n.part('Ventil', 'IFCVALVE', 'REGULATING', '<a >b'); n.part('Radiator', 'IFCSPACEHEATER', 'RADIATOR', '<in >ut'); n.run('Retur', pipe, [0, 1, 0], 5); n.part('Panna', 'IFCBOILER', 'WATER', '<in >ut');
    n.joins('Pumput-Frama Framb-Ventila Ventilb-Radiatorin Radiatorut-Retura Returb-Pannain Pannaut-Pumpin'); n.says('Radiatorin', { flow }); n.m.properties([n.ids.Ventil], 'Pset_ValveTypeCommon', { FlowCoefficient: `IFCREAL(${(flow * 10).toFixed(9)})` }); n.system('VS01', null);
    const id = await load(n.file()); const c = Object.assign(p.empty(), { density: 1000, viscosity: 1, rough: 0.0015, coefficient: 'kv', losses: { 'IFCSPACEHEATER|RADIATOR||': { value: 500, source: 'provet' }, 'IFCBOILER|WATER||': { value: 100, source: 'provet' } } });
    try {
      // 0.1 m/s inside 20 mm is 8 Pa/m: 80 and 40. The valve has ten times the flow as its Kv: 1e5 · 0.1² = 1000. The radiator 500 and the boiler 100: 1720 in all.
      const m = await p.load(id); const r = p.count(m.net, m.said, 'water', c, m.more); const [g] = r.roots;
      assert.deepEqual([r.roots.length, g.root.namn, g.sure, names(g.paths[0].parts).sort().join()], [1, 'Pump', true, 'Fram,Panna,Radiator,Retur,Ventil'], names(g.paths[0].parts).join()); near(assert, g.total, 1720, 'the circuit', 1e-6);
      const cv = p.count(m.net, m.said, 'water', Object.assign({}, c, { coefficient: 'cv' }), m.more); near(assert, cv.roots[0].total, 720 + 1000 / 0.865 ** 2, 'a Cv is 0.865 Kv', 1e-6);
      const un = p.count(m.net, m.said, 'water', Object.assign({}, c, { coefficient: '' }), m.more); near(assert, un.roots[0].total, 720, 'without the valve', 1e-6); assert.deepEqual([un.roots[0].least, un.roots[0].sure, un.missing.map((/** @type {any} */ x) => x.why)], [true, false, ['coefficient']], 'the file does not say which it is');
    } finally { await D.require('data/datasets').remove(id); }
    return 'ok';
  }, 60000);

  test('pressure drop: a proposed size is the least that is enough, and is held back where a neighbour would not fit (P-1611)', async (assert) => {
    const p = await mod(); const c = given(p, { velocity: 3, sizeSource: 'provet', losses: LOSSES });
    const go = async (/** @type {string} */ mains) => { const n = fork('storlek.ifc', mains); const id = await load(n.file()); try { const m = await p.load(id); const r = p.count(m.net, m.said, 'air', c, m.more); const list = p.propose(r, c); return { n, r, m, list, got: p.stepsOf(r, list, new Set(list.map((/** @type {any} */ x) => x.id))) }; } finally { await D.require('data/datasets').remove(id); } };
    // 0.1 m³/s at 3 m/s needs 0.0333 m²: 300 × 100 is 0.03 and too small, 400 × 200 is 0.08, 1.25 m/s. The branches have 2.5 m/s and stay.
    const fits = await go('400x200'); assert.deepEqual(fits.list.map((/** @type {any} */ x) => [x.id, x.size, x.type, x.why]), [[fits.n.ids.K1, '400×200', fits.n.ids['type 400x200'], '']]); near(assert, fits.list[0].velocity, 1.25, 'the velocity then', 1e-9);
    assert.deepEqual(fits.got, { steps: [{ tool: 'change_type', args: { ids: [fits.n.ids.K1], type: fits.n.ids['type 400x200'] } }], held: [] }); assert.deepEqual(p.stepsOf(fits.r, fits.list, new Set()).steps, [], 'only the chosen');
    const wrong = await go('200x100'); assert.deepEqual([wrong.got.steps, wrong.got.held.map((/** @type {any} */ x) => [x.id, x.why, x.to.namn])], [[], [[wrong.n.ids.K1, 'unfit', 'Aggregat']]], 'the unit\'s port is of the old size');
    const untold = await go(''); assert.deepEqual([untold.got.steps.length, untold.got.held[0].why], [0, 'untold'], 'a fitting that says no size is not taken to fit');
    // What fits neither now nor with a neighbour's new size is known before it is chosen (G505).
    assert.deepEqual([fits, wrong, untold].map((x) => Array.from(p.cannot(x.r, x.list).values(), (/** @type {any} */ y) => [y.id, y.why])), [[], [[wrong.n.ids.K1, 'unfit']], [[untold.n.ids.K1, 'untold']]]);
    const own = p.propose(fits.r, Object.assign({}, c, { sizes: '300x100; 400x100' })); assert.deepEqual(own.map((/** @type {any} */ x) => [x.size, x.why]), [['400×100', 'notype'], ['300×100', 'notype'], ['300×100', 'notype']], 'the least of the person\'s own list, which has no 200 × 100, without a type in the model');
    const none = p.propose(fits.r, Object.assign({}, c, { velocity: 0.1 })); assert.ok(none.length === 3 && none.every((/** @type {any} */ x) => x.size === null && x.why === 'none'), 'no size is enough');
    // At most 1 Pa/m: the mains again, 2.784 now; the branches have 0.78.
    assert.deepEqual(p.propose(fits.r, Object.assign({}, c, { velocity: null, loss: 1 })).map((/** @type {any} */ x) => x.id), [fits.n.ids.K1]);
    return 'ok';
  }, 60000);

  test('pressure drop: why no way can be followed is said, and a size that cannot become a step cannot be chosen (G504, G505)', async (assert) => {
    const p = await mod(); await D.ensure(['analysera'], () => true); const t = D.require('ui/i18n').t; const ids = /** @type {string[]} */ ([]);
    const shown = async (/** @type {any} */ n, /** @type {(q: (s: string) => any, id: string) => void} */ look) => {
      const id = await load(n.file()); ids.push(id); const host = document.createElement('div'); document.body.append(host); const ds = await D.require('data/datasets').get(id); const ctx = { ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast }, store: null, shell: null };
      try { await D.require('ui/analysis/pressure-panel').show(ctx, ds, host, { isCurrent: () => true, save: () => {}, mark: () => {} }); look((/** @type {string} */ s) => host.querySelector(s), id); } finally { host.remove(); }
    };
    const bare = (/** @type {string} */ name, /** @type {number|null} */ flow) => { const end = flow !== null; const n = D.require('tests/fixtures/flow-net').start(name); const duct = n.type('d', [0.2, 0.1]); n.part('Aggregat', 'IFCUNITARYEQUIPMENT', 'AIRHANDLER', '>ut'); n.run('K1', duct, [0, 0, 0], 5); if (end) n.part('Don', 'IFCAIRTERMINAL', 'DIFFUSER', '<a'); n.joins('Aggregatut-K1a' + (end ? ' K1b-Dona' : '')); if (flow !== null && flow >= 0) n.design('Don', flow); return n; };
    try {
      await shown(bare('utan-don.ifc', null), (q) => assert.equal(q('[data-pdrop-noway]').textContent, t('pdrop.noway.noterminal.air')));
      await shown(bare('noll.ifc', 0), (q) => assert.equal(q('[data-pdrop-noway]').textContent, t('pdrop.noway.zero.air', { n: '1' })));
      await shown(bare('utan-flode.ifc', -1), (q) => assert.ok(q('[data-pdrop-noway]').textContent === t('pdrop.noway') && q('[data-pdrop="' + ids[ids.length - 1] + '"]').textContent.includes(t('pdrop.why.noflow')), 'and then the reasons are there'));
      const n = fork('passar-inte.ifc', '200x100'); await shown(n, (q) => {
        const put = (/** @type {string} */ s, /** @type {any} */ v) => { const el = q(s); el.value = String(v); el.dispatchEvent(new Event('change', { bubbles: true })); }; put('[data-pdrop-velocity]', 3); const box = q(`[data-pdrop-size="${n.ids.K1}"]`);
        assert.ok(box && box.disabled && box.closest('tr').textContent.includes(t('pdrop.size.unfit', { name: 'Aggregat' })), 'grey, with the reason beside it: ' + q('[data-pdrop-sizes]').textContent); assert.equal(q('[data-pdrop-size-all]'), null, 'and nothing to choose all of');
      });
    } finally { for (const id of ids) { await D.require('platform/storage/idb').deleteSetting('pressure.air.' + id).catch(() => {}); await D.require('data/datasets').remove(id); } }
    return 'ok';
  }, 60000);

  test('pressure drop: the tool in Analysera takes what the person gives, says what is not counted and hands the chosen sizes to Ändringar (P-1611)', async (assert) => {
    const p = await mod(); await D.ensure(['analysera'], () => true); const n = fork('tryck-verktyg.ifc', '400x200'); const id = await load(n.file()); const host = document.createElement('div'); document.body.append(host);
    const q = (/** @type {string} */ s) => /** @type {any} */ (host.querySelector(s)); const openIn = D.require('data/open-in'); const open = openIn.open; let handed = /** @type {any} */ (null); const saved = /** @type {any[]} */ ([]); const marked = /** @type {any[]} */ ([]);
    const put = (/** @type {string} */ s, /** @type {any} */ v) => { const el = q(s); el.value = String(v); el.dispatchEvent(new Event('change', { bubbles: true })); }; const kind = () => q('[data-pdrop-total]').getAttribute('kind');
    try {
      openIn.open = (/** @type {any} */ _c, /** @type {any} */ _id, /** @type {any} */ x) => { handed = x; };
      const ds = await D.require('data/datasets').get(id); const ctx = { ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast }, store: null, shell: null };
      await D.require('ui/analysis/pressure-panel').show(ctx, ds, host, { isCurrent: () => true, save: (/** @type {any} */ x) => saved.push(x), mark: (/** @type {any} */ ...x) => marked.push(x) });
      assert.ok(q('[data-pdrop-nofluid]') && kind() === 'warn' && q('[data-pdrop-unsure]'), 'nothing given, nothing counted, and not green');
      put('[data-pdrop-density]', 1.2); put('[data-pdrop-viscosity]', 15); put('[data-pdrop-rough]', 0.15); assert.ok(q('[data-pdrop-unsourced]') && q('[data-pdrop-asked]').getAttribute('data-pdrop-asked') === '3', 'a source is asked for, and three losses');
      for (const [key, v] of Object.entries(LOSSES)) { assert.equal(kind(), 'warn'); put(`[data-pdrop-loss="${key}"]`, v.value); put(`[data-pdrop-loss-source="${key}"]`, v.source); }
      put('[data-pdrop-fluidSource]', 'provet'); put('[data-pdrop-roughSource]', 'provet'); assert.ok(!q('[data-pdrop-unsourced]') && !q('[data-pdrop-unsure]') && !q('[data-pdrop-missing]') && kind() === null, 'all counted; no fan pressure to hold it against, so not green');
      const number = D.require('ui/i18n').formatNumber; assert.ok(q('[data-pdrop-total]').textContent.includes(number(67.1, { maximumFractionDigits: 1 })) && q('[data-pdrop-branches] tbody').textContent.includes(number(13.5, { maximumFractionDigits: 1 })), host.textContent || '');
      put('[data-pdrop-velocity]', 3); assert.equal(q('[data-pdrop-size-go]').hasAttribute('disabled'), true, 'nothing chosen yet'); const box = q(`[data-pdrop-size="${n.ids.K1}"]`); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); assert.equal(q('[data-pdrop-size-go]').hasAttribute('disabled'), false);
      q('[data-pdrop-size-go]').click(); assert.deepEqual(handed && handed.openModelAi, { datasetId: id, mode: 'change', steps: [{ tool: 'change_type', args: { ids: [n.ids.K1], type: n.ids['type 400x200'] } }] });
      // The field in focus stays where it is when the answers above it grow and shrink (P-2884).
      host.style.cssText = 'height:300px; overflow-y:auto; position:fixed; left:0; top:0; width:600px;'; q('[data-pdrop-sizing]').details.open = true; const own = q('[data-pdrop-velocity]'); (own.querySelector('input') || own).focus(); own.scrollIntoView({ block: 'center' }); const top = () => own.getBoundingClientRect().top; const [was, high] = [top(), host.scrollHeight];
      put('[data-pdrop-rough]', ''); assert.ok(host.scrollHeight !== high && Math.abs(top() - was) < 2, `${was} to ${top()}, ${high} to ${host.scrollHeight}`); put('[data-pdrop-rough]', 0.15); host.style.cssText = '';
      q('[data-pdrop-save]').click(); assert.deepEqual([saved[0].rows.length, saved[0].columns.length, saved[0].rows[0].slice(0, 3)], [8, 6, ['Aggregat', 'Don2', 'Don2']]);
      put(`[data-pdrop-loss="${Object.keys(LOSSES)[1]}"]`, ''); assert.equal(kind(), 'warn', 'taken away again'); q('[data-pdrop-mark-missing]').click(); assert.deepEqual(marked[0][0], [n.ids.T]);
      await waitFor(async () => (await p.choice(id, 'air')).velocity === 3, 20000, 'what was given is kept');
    } finally { openIn.open = open; host.remove(); await D.require('platform/storage/idb').deleteSetting('pressure.air.' + id).catch(() => {}); await D.require('data/datasets').remove(id); }
    return 'ok';
  }, 60000);
})();
