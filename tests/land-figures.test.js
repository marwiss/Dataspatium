// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the figures read again in the acts on 2026-12-23: the U-values by what the case is in Denmark and the Faroes (data/part-cases),
 * the way out in Denmark, the Faroes and Greenland, Iceland's least glass, Finland's least air for a dwelling, Denmark's glazed roofs and
 * insulated panels (analysis/curtain-parts, analysis/window-balance), Iceland's average of the outer walls, the whole building's loss there and in Greenland, and the share of windows and doors in
 * Greenland, Denmark and the Faroes (analysis/part-checks) and Norway's supply of energy (analysis/energy-supply).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (k, p) => D.t(k, p);
  const mod = (name) => D.ensure(['draw', 'analysera'], () => D.require(name));
  const values = (id) => /** @type {any} */ (D.require('data/rulesets').valuesOf(id));
  /** The country and the choices as they were when the test is over. */
  async function keeping(fn) { const country = D.require('data/country'); const choice = D.require('data/ruleset-choice'); const was = country.choice(); const chosen = choice.all(); try { await choice.restore({}); return await fn(country, choice); } finally { await country.set(was); await choice.restore(chosen); } }

  test('U-values by what the case is, in Denmark, the Faroes, Iceland and Greenland alone', async (assert) => keeping(async (country, choice) => {
    const energy = await mod('analysis/energy'); const cases = D.require('data/part-cases'); const env = { unknown: 0, elements: ['wall', 'roof', 'floor', 'door', 'window'].map((part) => ({ part, area: 10, u: 0.2 })) };
    const limits = (kase) => energy.summary(env, 'bfs2026', 'multi', 0, kase).parts.map((p) => p.alter).join(' ');
    // In the order of the envelope's parts: wall, window, door, roof, floor.
    await country.set('DK'); assert.deepEqual(['', 'new', 'addition', 'extended', 'cool', 'altered', 'cabin'].map(limits), ['0.3  1 0.2 0.2', '0.3  1 0.2 0.2', '0.15  1 0.12 0.1', '0.3  1 0.2 0.2', '0.25  1 0.15 0.15', '0.18  1 0.12 0.1', '0.25 1.8 1.8 0.15 0.15'], 'BR18 annex 2 tables 1 to 4');
    await country.set('FO'); assert.deepEqual(['', 'addition', 'cool', 'altered', 'cabin'].map(limits), ['0.3  1.8 0.2 0.2', '0.15  1.8 0.1 0.1', '0.25  1.8 0.15 0.15', '0.2 1.65 1.65 0.15 0.12', '0.3  1.8 0.2 0.2'], 'BK17 7.5, 7.3.2 and 7.4.2; an unknown case is the first');
    await choice.setOwn('energy', { 'alter.wall': 0.11 }, 'Bygherren'); assert.equal(limits('altered').split(' ')[0], '0.11', 'the person\'s own go first');
    const has = D.require('ui/i18n').has; for (const [id, list] of Object.entries(cases.CASES)) { assert.ok(D.require('data/rulesets').of(id), id); assert.deepEqual(Object.keys(list).filter((k) => !has('energy.case.' + k)), []); }
    await choice.restore({}); await country.set('IS'); assert.deepEqual(['', 'mild', 'altered'].map(limits), ['0.4 2 3 0.2 0.3', '0.4 3  0.3 0.4', '0.4 2 3 0.2 0.3'], 'tables 13.01 and 13.02'); await country.set('GL'); assert.deepEqual(['', 'framed', 'warmed'].map(limits), ['0.3 1.8 1.8 0.2 0.2', '0.4 2.9 2.9 0.25 0.3', '0.4 2.9 2.9 0.25 0.3'], 'BR06 8.2 and 8.5');
    for (const code of ['SE', 'NO', 'AX']) { await country.set(code); assert.deepEqual([cases.current(), limits('addition') === limits('')], [null, true], code); }
    await country.set('SE'); assert.equal(limits(''), '0.18 1.1 1.1 0.13 0.15', 'Sweden as before'); return 'ok';
  }));

  test('the way out: a part one way only counts more in Denmark, and a long way is judged where the app measures more than the rule', async (assert) => keeping(async (country) => {
    const a = await mod('analysis/building-analysis'); const said = (id, class0, limit, distance) => a.wayVerdict({ distance, level: 0 }, limit, class0, values(id).way, values(id).level); const dk = 'dk-fire-vejl-5';
    assert.deepEqual([20, 21, 30, 31].map((d) => said(dk, 'DK30', 30, d)), ['within', 'judge', 'judge', 'guide'], '1.5 times at most');
    assert.deepEqual([['fo-fire-bk17', 'FO25'], ['gl-fire-br06', 'GL25']].flatMap(([id, c]) => [said(id, c, 25, 25), said(id, c, 25, 26), said(id, c, 25, 80)]), ['within', 'judge', 'judge', 'within', 'judge', 'judge']);
    const { has } = D.require('ui/i18n'); assert.ok(['dk', 'fo', 'gl', 'is', 'fi'].every((c) => has('banalys.escape.limit.' + c))); await country.set('DK'); assert.deepEqual(a.occupancies(), ['DK30', 'DK45', 'DK60']);
    const ds = await D.require('io/import').run(new File([D.require('tests/house-fixture').house().text], 'hus.ifc'), { format: 'model' }, null, 'Hus');
    try {
      const far = a.noteOf(await a.run(ds.id, 'escape', Object.assign({}, a.DEFAULTS, { occupancy: 'DK30' })), t, String); assert.ok(far.includes(t('banalys.escape.limit.dk', { limit: '30' })), far);
      // Iceland: a tenth of the floor and never under 1 m²; Finland: a dwelling has at least 18 l/s.
      await country.set('IS'); const lit = await a.run(ds.id, 'daylight', Object.assign({}, a.DEFAULTS)); assert.deepEqual([lit.pane, lit.atleast], [0.1, 1]); lit.rooms = [{ stay: true, floor: 5, glass: 0.9 }, { stay: true, floor: 5, glass: 1 }, { stay: true, floor: 20, glass: 1.9 }]; lit.named = true; lit.windows = 1;
      const say = a.noteOf(lit, t, String); assert.ok(say.includes(t('banalys.daylight.pane.least', { low: '2', n: '3', share: '10', area: '1' })), say);
      await country.set('FI'); assert.equal(D.require('data/ruleset-choice').figures('daylight').set.id, 'fi-daylight-631-2024', '1008/2017 was replaced'); const air = a.noteOf(await a.run(ds.id, 'air', Object.assign({}, a.DEFAULTS)), t, String); assert.ok(air.includes(t('banalys.air.unit', { flow: '18' })), air);
      await country.set('SE'); assert.ok(!a.noteOf(await a.run(ds.id, 'air', Object.assign({}, a.DEFAULTS)), t, String).includes('18 l/s'));
    } finally { await D.require('data/datasets').remove(ds.id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }), 60000);

  test('Norway\'s guidance is cited by the paragraph it stands under', async (assert) => {
    const rules = D.require('data/rule-tables-nordic').NO(); const of = (id) => { const r = rules.find((x) => x.id === id); return [r.section, r.regulation.link.split('/').pop()]; };
    assert.deepEqual([of('no-escape-window'), of('no-escape-sill'), of('no-door-stair')], [['§ 11-13', '11-13'], ['§ 11-13', '11-13'], ['§ 12-14', '12-14']]); return 'ok';
  });

  test('curtain walls in Denmark: a glazed roof, a leaning part and the insulated panels (P-1641)', async (assert) => {
    const c = await mod('analysis/curtain-parts'); const w = D.require('analysis/window-balance'); const rules = values('dk-energy-br18').windows;
    assert.deepEqual([c.slope(1, 1), c.slope(0, 0), c.isRoof(null), c.isRoof(90), c.isRoof(75), c.isRoof(60), c.isRoof(45), c.isRoof(0)].map((x) => (typeof x === 'number' ? Math.round(x) : x)), [45, null, false, false, false, null, true, true]);
    const glass = (id, roof) => ({ id, name: 'G' + id, u: 1, g: null, roof, wall: true }); const at = (top) => w.judge([glass(1, false), glass(2, true), glass(3, null)], rules, 0.9, 0.5, top).groups.map((x) => [x.roof, x.value === null ? null : Math.round(x.value), x.least, x.ok]);
    assert.deepEqual(at({ g: 0.3 }), [[false, 8, 0, true], [true, 13, 10, true], [null, null, null, null]], '§ 258: 196.4 · 0.5 − 90.36 and 345 · 0.3 − 90.36; a leaning part is not judged');
    assert.deepEqual([at({ g: 0.29, as: 'roof' }), at({ as: 'facade' })], [[[false, 8, 0, true], [true, 10, 10, false]], [[false, 8, 0, true], [true, null, 10, null]]], 'as the person says, and a roof without its gw is open');
    assert.deepEqual([[0.5, 0.6], [0.5, 0.61], [0.5, null]].map((list) => c.judge(list.map((u) => ({ u })), rules.panel).state), ['within', 'over', 'open']);
    // A model with a facade of a glass panel and an aluminium one, and a glazed roof lying on top.
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'glasfasad.ifc' }); const plate = (x, y, z, dx, dy, dz) => m.add(`IFCPLATE('${m.G()}',$,'Panel',$,$,#${m.place(x, y, z)},#${m.box(dx, dy, dz)},$,.CURTAIN_PANEL.)`); const wall = (name) => m.add(`IFCCURTAINWALL('${m.G()}',$,'${name}',$,$,#${m.place()},$,$,.NOTDEFINED.)`);
    const front = wall('Fasad'); const top = wall('Tak'); const a = plate(1, 0, 0, 1.9, 0.03, 2.6); const b = plate(3, 0, 0, 1.9, 0.03, 2.6); const roof = plate(2, 2, 2.6, 3.9, 3.9, 0.03); m.aggregate(front, [a, b]); m.aggregate(top, [roof]); m.contain(m.storeys[0], [front, top]);
    const made = (ids, name) => m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,${m.list(ids)},#${m.add(`IFCMATERIAL('${name}',$,$)`)})`); made([a], 'Isolerglas'); made([b], 'Aluminiumkassett');
    m.properties([front, top], 'Pset_CurtainWallCommon', { IsExternal: 'IFCBOOLEAN(.T.)', ThermalTransmittance: 'IFCTHERMALTRANSMITTANCEMEASURE(0.9)' }); m.properties([b], 'Pset_PlateCommon', { ThermalTransmittance: 'IFCTHERMALTRANSMITTANCEMEASURE(0.7)' });
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Glasfasad');
    try {
      const got = await w.windowsOf(ds.id); assert.deepEqual([got.facades, got.roofs, got.leaning, got.plain, got.closed.map((x) => [x.name, x.u]), got.windows.map((x) => [x.name, x.roof, x.u])], [1, 1, 0, 1, [['Panel', 0.7]], [['Fasad', false, 0.9], ['Tak', true, 0.9]]], JSON.stringify(got));
      const rows = w.tableOf(w.judge(got.windows, rules, null, 0.5, { g: 0.4 }), t, got.closed, rules.panel).rows; assert.deepEqual(rows.map((r) => [r[2], r[8]]), [[t('energy.w.wall'), t('energy.ok')], [t('energy.w.glassroof'), t('energy.ok')], [t('energy.w.panel'), t('energy.notok')]]);
    } finally { await D.require('data/datasets').remove(ds.id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('Iceland\'s average of the outer walls and Greenland\'s parts without a frame (P-1778, P-1779)', async (assert) => keeping(async (country, choice) => {
    const p = await mod('analysis/part-checks'); const energy = D.require('analysis/energy'); const cases = D.require('data/part-cases'); const e = (part, area, u, areaFrom = 'NetSideArea') => ({ part, area, u, areaFrom }); const of = (elements, more = {}) => Object.assign({ elements, unknown: 0 }, more);
    const mean = (elements, more) => { const x = p.meanOf(of(elements, more), 0.85); return [x.value === null ? null : Math.round(x.value * 1000) / 1000, x.state]; }; const wall = e('wall', 70, 0.3);
    assert.deepEqual([mean([]), mean([wall, e('window', 30, 2), e('roof', 100, 5), e('rooflight', 9, 9)]), mean([wall, e('window', 40, 2)]), mean([wall, e('window', 30, null)])], [[null, 'none'], [0.81, 'within'], [0.918, 'over'], [0.3, 'missing']], 'walls, windows and doors, not the roof');
    assert.deepEqual([mean([e('wall', 100, 0.3, 'GrossSideArea'), e('window', 30, 2)]), mean([wall], { unknown: 1 }), mean([wall, e('window', 20, 2)], { leaning: 1 })].map((x) => x[1]), ['judge', 'judge', 'judge'], 'never within on what is not known');
    const share = (heated, elements = [e('window', 20, 1), e('door', 2, 1), e('wall', 90, 1)], more) => p.shareOf(of(elements, more), heated, 22).state; assert.deepEqual([share(null), share(100), share(99), share(200, undefined, { unknown: 2 }), share(100, [e('window', null, 1)])], ['heated', 'within', 'over', 'judge', 'judge'], '8.2 stk. 5');
    const says = (kase, elements, heated) => { const env = of(elements); const sum = energy.summary(env, 'bfs2026', 'multi', 0, kase); const rows = energy.tableOf(env, sum, 'parts', t).rows; const x = p.extra(env, sum, cases.pick(kase), country.current(), heated, t, String); return [rows.slice(0, sum.parts.length).map((r) => r[7]), x.rows.map((r) => [r[3], r[6], r[7]]), x.note]; }; const J = t('energy.judge'); const Y = t('energy.ok'); const N = t('energy.notok');
    await country.set('GL'); const gl = [0.2, 0.25, 0.31].map((u) => says('', [e('wall', 90, u), e('floor', 50, 0.15), e('window', 11, 1.9)], 50)); assert.deepEqual(gl.map((x) => x[0]), [[Y, N, Y], [J, N, Y], [N, N, Y]], 'a light wall 0.20, a heavy one 0.30'); assert.deepEqual(gl[1][1], []); assert.ok([t('energy.x.below', { what: t('energy.part.window') }), t('energy.x.ask', { what: t('energy.part.wall') }), t('energy.x.fine', { what: t('energy.part.floor') })].every((x) => gl[1][2].includes(x)), gl[1][2]);
    assert.ok(gl[1][2].includes(t('energy.x.why.GL.wall')) && gl[1][2].includes(t('energy.x.share.within', { area: '11', value: '22', limit: '22' })), gl[1][2]); assert.deepEqual(says('framed', [e('wall', 90, 0.31), e('floor', 50, 0.3), e('window', 11, 2.9)], null)[0], [J, Y, Y], '8.5');
    await country.set('IS'); const is = says('', [e('wall', 70, 0.35), e('window', 40, 2), e('rooflight', 2, 2.5), e('floor', 50, 0.2)], null); assert.deepEqual([is[0], is[1][0]], [[J, Y, N, Y], [0.95, 0.85, N]]);
    assert.deepEqual(says('', [e('window', 5, 2.4), e('rooflight', 2, 2.41)], null)[0], [J, N], '13.3.1: a fifth over while the whole keeps its loss'); assert.equal(says('altered', [e('window', 5, 2.4)], null)[0][0], N); assert.deepEqual(says('altered', [wall], null)[1], [], 'no average in table 13.02');
    await choice.setOwn('energy', { 'alter.wall': 0.4, 'alter.window': 2.2 }, 'Bygherren'); assert.deepEqual(says('', [e('wall', 70, 0.35), e('rooflight', 2, 2.1)], null)[0], [Y, Y], 'the person\'s own figures hold alone'); await choice.restore({});
    const { has } = D.require('ui/i18n'); for (const [id, list] of Object.entries(cases.CASES)) { const code = id.slice(0, 2).toUpperCase(); for (const k of Object.values(list)) for (const part of Object.keys(k.strict || {})) assert.ok(k.strict[part] < k.alter[part] && has(`energy.x.why.${code}.${part}`), id + part); }
    // A window in a wall, one in a roof by its opening, one said to be a skylight, and one lying free.
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'takfonster.ifc' }); const window = (name, z, kind, box) => m.add(`IFCWINDOW('${m.G()}',$,'${name}',$,$,#${m.place(1, 0, z)},#${m.box(...box)},$,1.2,1.,.${kind}.,$,$)`); const opening = () => m.add(`IFCOPENINGELEMENT('${m.G()}',$,$,$,$,#${m.place(1, 0, 1)},#${m.box(1, 0.4, 1.2)},$,.OPENING.)`);
    const outer = m.add(`IFCWALL('${m.G()}',$,'Yttervägg',$,$,#${m.place()},#${m.box(5, 0.3, 2.7)},$,.SOLIDWALL.)`); const roof = m.add(`IFCSLAB('${m.G()}',$,'Yttertak',$,$,#${m.place(0, 0, 2.7)},#${m.box(5, 5, 0.3)},$,.ROOF.)`); const deep = [0.3, 0.4, 0.3];
    const list = [window('Vägg', 1, 'WINDOW', deep), window('Tak', 2.7, 'WINDOW', deep), window('Lanternin', 2.7, 'SKYLIGHT', deep), window('Fri', 3, 'WINDOW', [1, 1.2, 0.05])]; for (const [host, w] of [[outer, list[0]], [roof, list[1]]]) { const hole = opening(); m.add(`IFCRELVOIDSELEMENT('${m.G()}',$,$,$,#${host},#${hole})`); m.add(`IFCRELFILLSELEMENT('${m.G()}',$,$,$,#${hole},#${w})`); }
    m.contain(m.storeys[0], [outer, roof, ...list]); m.properties(list, 'Pset_WindowCommon', { IsExternal: 'IFCBOOLEAN(.T.)', ThermalTransmittance: 'IFCTHERMALTRANSMITTANCEMEASURE(1.9)' });
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Takfönster');
    try {
      const env = await energy.envelopeOf(ds.id); const got = await p.split(ds.id, env, cases.pick('')); assert.deepEqual(['Vägg', 'Tak', 'Lanternin', 'Fri'].map((name) => got.elements.find((x) => x.name === name).part), ['window', 'rooflight', 'rooflight', 'rooflight'], JSON.stringify(got)); assert.equal(got.leaning, 0);
      await country.set('SE'); assert.equal(await p.split(ds.id, env, cases.pick('')), env, 'only where the case has a limit for them');
    } finally { await D.require('data/datasets').remove(ds.id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }), 60000);

  test('the share of windows and doors in Denmark and the Faroes, and the whole loss in Iceland and Greenland (P-1825, P-1826)', async (assert) => keeping(async (country) => {
    const p = await mod('analysis/part-checks'); const energy = D.require('analysis/energy'); const cases = D.require('data/part-cases'); const e = (part, area, u, areaFrom = 'NetSideArea') => ({ part, area, u, areaFrom }); const { has } = D.require('ui/i18n');
    const says = (kase, elements, heated, bridges = null, joints = {}, more = {}) => { const env = Object.assign({ elements, unknown: 0 }, more); const sum = energy.summary(env, 'bfs2026', 'multi', bridges, kase); const picked = cases.pick(kase); const w = picked.whole ? p.wholeOf(env, sum, picked, heated, joints) : null; const x = p.extra(env, sum, picked, country.current(), heated, t, String, joints);
      return { note: x.note, rows: x.rows.map((r) => [r[0], r[3], r[4], r[6], r[7]]), whole: w && [w.state, ...[w.own, w.low, w.limit].map((v) => (v === null ? null : Math.round(v * 10) / 10)), w.missing.join(' ')] }; };
    const glass = [e('window', 20, 1), e('door', 2, 1), e('wall', 90, 0.1)];
    for (const [code, kase, limit] of [['DK', 'addition', 22], ['DK', 'cool', 22], ['DK', 'cabin', 30], ['FO', 'addition', 22]]) {
      await country.set(code); const floor = 2200 / limit; const within = says(kase, glass, floor + 0.01).note; const over = says(kase, glass, floor - 1).note; const more = t(`energy.x.share.else.${code}.${kase}`, { limit: String(limit) });
      assert.ok(has(`energy.x.share.else.${code}.${kase}`) && has('energy.x.heated.tip.' + code) && !within.includes(more) && over.includes(more), code + kase + over); assert.ok(says(kase, glass, null).note.includes(t('energy.x.share.heated', { area: '22', limit: String(limit) })));
    }
    for (const [code, kase] of [['DK', 'new'], ['DK', 'altered'], ['FO', 'cool'], ['FO', 'altered']]) { await country.set(code); assert.equal(cases.pick(kase).openings, undefined, code + kase); }
    // Iceland: 100 m² of heavy wall 0.40 (a light one 0.30), 20 m² of window 2.0 and 50 m² of roof 0.20 may lose 90 W/K, or 80 with light walls.
    await country.set('IS'); const house = (u) => [e('wall', 100, u), e('window', 20, 2), e('roof', 50, 0.2)]; const whole = (u, bridges, more) => says('', house(u), null, bridges, {}, more).whole;
    assert.deepEqual([whole(0.3, null), whole(0.25, 5), whole(0.35, 0), whole(0.35, 5.1), whole(0.25, 5, { unknown: 2 })], [['missing', null, null, null, 'bridges'], ['within', 80, 80, 90, ''], ['between', 85, 80, 90, ''], ['over', 90.1, 80, 90, ''], ['judge', 80, 80, 90, '']], '13.2.3');
    assert.deepEqual([says('', house(0.3).concat(e('curtainwall', 9, 1)), null, 0).whole[4], says('', [e('wall', 9, null)], null, 0).whole[4], says('altered', house(0.3), null, 0).whole], ['limit', 'parts', null]);
    const is = says('', house(0.35), null, 5.1); assert.deepEqual(is.rows.slice(-2), [[t('energy.x.whole.IS'), null, 90.1, null, t('energy.notok')], [t('energy.x.whole.limit'), null, 90, null, '']]); assert.ok(is.note.includes(t('energy.x.whole.over.IS')), is.note);
    // Greenland: 100 m² of wall, 20 of window, 50 of floor and 50 of roof beside 50 m² heated: 11 m² of window may count, and 9 are wall; the foundation is 30 m.
    await country.set('GL'); const gl = [e('wall', 100, 0.25), e('window', 20, 1.5), e('floor', 50, 0.15), e('roof', 50, 0.15)]; const joints = (psi, length = 30) => ({ foundation: { psi, length }, window: { psi: null, length: null }, roof: { psi: null, length: null } });
    const frame = (psi, u = 1.5, heated = 50) => { const j = joints(psi); return says('framed', gl.map((x) => (x.part === 'window' ? e('window', 20, u) : x)), heated, p.jointsLoss(j), j).whole; };
    assert.deepEqual([frame(0.2), frame(0.2, 0.5), frame(0.6, 2)], [['between', 76, 62.6, 80, ''], ['within', 56, 62.6, 80, ''], ['over', 98, 62.6, 80, '']], '8.3: 109 m² of wall at 0.20 to 0.30, 11 m² at 1.8, floor and roof at 0.15 to 0.20 and 30 m at 0.20 to 0.25');
    assert.deepEqual([frame(0.2, 1.5, null)[4], says('framed', gl, 50, 6).whole[4], says('framed', gl, 200, 0).whole[0], says('framed', gl, 50, null).whole[4]], ['heated', 'lengths', 'within', 'bridges']);
    assert.deepEqual([p.jointsLoss(joints(0.2)), p.jointsLoss(joints(0.2, null)), p.jointsLoss({})], [6, null, null]);
    const linear = (kase, psi) => p.linearOf(cases.pick(kase), { foundation: { psi, length: null }, window: { psi: 0.1, length: null }, roof: { psi: 0.1, length: null } }).map((x) => x.id + ':' + x.state).join(' ');
    assert.deepEqual([linear('', 0.2), linear('', 0.21), linear('', 0.26), linear('framed', 0.6), linear('warmed', 0.61)], ['foundation:within window:over roof:within', 'foundation:judge window:over roof:within', 'foundation:over window:over roof:within', 'foundation:within window:within roof:within', 'foundation:over'], '8.2 stk. 2-4 and 8.5 stk. 2-3');
    const out = says('framed', gl, 50, 21, joints(0.7)); assert.deepEqual(out.rows[0], [t('energy.x.linear', { what: t('energy.x.joint.foundation') }), 0.7, null, 0.6, t('energy.notok')]); assert.ok(out.note.includes(t('energy.x.whole.over.GL')) && out.note.includes(t('energy.x.whole.excess', { area: '9', limit: '22' })), out.note);
    await country.set('SE'); assert.equal(cases.pick(''), null); return 'ok';
  }));

  test('the heat loss frame of an addition in Denmark and the Faroes, and of a Danish holiday home (P-1849)', async (assert) => keeping(async (country) => {
    const p = await mod('analysis/part-checks'); const energy = D.require('analysis/energy'); const cases = D.require('data/part-cases'); const e = (part, area, u) => ({ part, area, u, areaFrom: 'NetSideArea' });
    const says = (kase, elements, heated, bridges, joints = {}, old = null) => { const env = { elements, unknown: 0 }; const sum = energy.summary(env, 'bfs2026', 'multi', bridges, kase); const w = p.wholeOf(env, sum, cases.pick(kase), heated, joints, old); const x = p.extra(env, sum, cases.pick(kase), country.current(), heated, t, String, joints, old);
      return { note: x.note, marks: Object.fromEntries(sum.parts.map((q) => [q.part, q.slack ? 'slack' : q.alterOk])), whole: [w.state, ...[w.own, w.limit].map((v) => (v === null ? null : Math.round(v * 100) / 100)), w.missing.join(' ')] }; };
    // 40 m² of wall, 10 of window and 30 of roof and floor beside 30 m² heated: 6.6 m² of window may count, and 3.4 are wall.
    const room = (wall, window) => [e('wall', 40, wall), e('window', 10, window), e('roof', 30, 0.12), e('floor', 30, 0.1)]; const foot = { foundation: { psi: 0.12, length: 20 } };
    await country.set('DK');
    assert.deepEqual([says('extended', room(0.15, 1), 30, 0).whole, says('extended', room(0.15, 1.4), 30, 0).whole, says('extended', room(0.15, 1.4), 30, 0, {}, 10).whole, says('extended', room(0.15, 1), 30, 2.4, foot).whole], [['over', 22.6, 21.03, ''], ['over', 26.6, 22.35, ''], ['within', 26.6, 27.35, ''], ['over', 25, 23.43, '']], '§ 273: 1.2 or the windows\' own, the higher; § 272 stk. 2: half the old facade');
    const dk = says('extended', room(0.31, 1), 30, 0); assert.deepEqual(dk.marks, { wall: false, window: null, roof: true, floor: true }); assert.ok(dk.note.includes(t('energy.x.whole.over.DK')) && dk.note.includes(t('energy.x.whole.old.none')), dk.note); assert.equal(says('extended', room(0.15, 1), null, 0).whole[3], 'heated');
    assert.ok(says('extended', room(0.15, 1), 30, 0, {}, 10).note.includes(t('energy.x.whole.old.DK', { value: '5' })));
    // The holiday home: over table 4 is a question for the whole, over § 257 it is not met.
    const cabin = says('cabin', [e('wall', 50, 0.3), e('window', 5, 2), e('roof', 40, 0.1), e('floor', 40, 0.21)], 40, 0); assert.deepEqual([cabin.marks, cabin.whole], [{ wall: 'slack', window: 'slack', roof: true, floor: false }, ['over', 37.4, 33.5, '']]); assert.ok(cabin.note.includes(t('energy.x.slack.DK', { what: t('energy.part.wall'), limit: '0.25' })), cabin.note);
    assert.equal(says('cabin', [e('wall', 50, 0.3), e('roof', 40, 0.08), e('floor', 40, 0.1)], 40, 0).whole[0], 'within');
    await country.set('FO'); assert.deepEqual([says('extended', room(0.15, 1), 30, 0).whole, says('extended', room(0.15, 1), 30, 0, {}, 4).whole], [['over', 22.6, 19.11, ''], ['within', 22.6, 23.11, '']], '7.3.3: the windows\' own U-value and the whole old facade'); assert.ok(says('extended', room(0.15, 1), 30, 0, {}, 4).note.includes(t('energy.x.whole.old.FO', { value: '4' })));
    const { has } = D.require('ui/i18n'); for (const [id, list] of Object.entries(cases.CASES)) for (const k of Object.values(list)) if (k.whole) { const code = id.slice(0, 2).toUpperCase(); const key = k.whole.key || code; assert.ok(['energy.x.whole.' + key, 'energy.x.whole.over.' + key].concat(k.whole.old ? ['energy.x.whole.old.' + key, 'energy.x.old.tip.' + code] : [], k.slack ? ['energy.x.slack.' + code] : []).every(has), id + key); }
    return 'ok';
  }));

  test('energy supply: TEK17 § 14-4 by the kind and size of the building (P-1689)', async (assert) => {
    const f = await mod('analysis/energy-supply'); const rules = values('no-energy-tek17').supply; const none = { chimneys: 0, fossil: [] }; const at = (input, facts = none) => { const x = f.evaluate(rules, input, facts); return [x.state, x.rows.map((r) => r.id + ':' + r.state).join(' ')]; };
    assert.deepEqual([at({}), at({ kind: 'small' }), at({ kind: 'cabin', area: '70' })], [['choose', ''], ['area', ''], ['exempt', '']]);
    assert.deepEqual([at({ kind: 'cabin', area: '150', fossil: 'no' }), at({ kind: 'small', area: '70', free: 'yes', fossil: 'no' }), at({ kind: 'small', area: '70', fossil: 'no' })], [['ok', 'fossil:ok'], ['ok', 'fossil:ok'], ['missing', 'fossil:ok heat:missing']], '§ 14-5 (1) and (3)');
    const big = { kind: 'other', area: '1001', fossil: 'no', share: '60', low: 'yes', central: 'yes' }; assert.deepEqual([at(big), at(Object.assign({}, big, { area: '1000' })), at(Object.assign({}, big, { share: '59,9' })), at(Object.assign({}, big, { central: 'no', low: '' })), at(Object.assign({}, big, { kind: 'small', heat: 'water' }))],
      [['ok', 'fossil:ok share:ok low:ok central:ok'], ['ok', 'fossil:ok'], ['below', 'fossil:ok share:below low:ok central:ok'], ['below', 'fossil:ok share:ok low:missing central:below'], ['ok', 'fossil:ok heat:ok']], 'over 1 000 m² and no small house');
    assert.deepEqual([at({ kind: 'small', area: '160', fossil: 'yes', heat: 'none' }), at({ kind: 'cabin', area: '160', fossil: 'no', heat: 'none' }), at({ kind: 'small', area: '160', fossil: 'no', heat: 'chimney' }, { chimneys: 1, fossil: ['Panna'] })], [['below', 'fossil:below heat:below'], ['judge', 'fossil:ok heat:judge'], ['judge', 'fossil:judge heat:ok']]);
    const got = f.evaluate(rules, big, none); assert.deepEqual(f.tableOf(got, t).rows[1], [t('energy.s.r.share', { limit: 60 }), '60 %', t('energy.s.is.ok'), 'TEK17 § 14-4 (2)']); assert.ok(f.noteOf(rules, got, none, t, String).includes(t('energy.s.state.ok')));
    const { has } = D.require('ui/i18n'); const keys = f.KINDS.map((k) => 'kind.' + k).concat(f.HEATS.map((k) => 'heat.' + k), ['free', 'fossil', 'heat', 'share', 'low', 'central'].flatMap((k) => ['f.' + k, `f.${k}.tip`]), ['fossil', 'share', 'low', 'central', 'heat'].flatMap((k) => ['r.' + k, 'short.' + k]), ['ok', 'below', 'judge'].map((k) => 'is.' + k), ['choose', 'area', 'exempt', 'below', 'missing', 'judge', 'ok'].map((k) => 'state.' + k)); assert.deepEqual(keys.filter((k) => !has('energy.s.' + k)), []);
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'panna.ifc' }); const boiler = m.add(`IFCBOILER('${m.G()}',$,'Oljepanna',$,$,#${m.place()},#${m.box(1, 1, 1)},$,.WATER.)`); const flue = m.add(`IFCCHIMNEY('${m.G()}',$,'Skorsten',$,$,#${m.place(2, 0, 0)},#${m.box(0.5, 0.5, 5)},$,.NOTDEFINED.)`); m.contain(m.storeys[0], [boiler, flue]);
    const source = m.add("IFCPROPERTYENUMERATEDVALUE('EnergySource',$,(IFCLABEL('OIL')),$)"); const set = m.add(`IFCPROPERTYSET('${m.G()}',$,'Pset_BoilerTypeCommon',$,(#${source}))`); m.add(`IFCRELDEFINESBYPROPERTIES('${m.G()}',$,$,$,(#${boiler}),#${set})`);
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Panna'); try { assert.deepEqual(await f.factsOf(ds.id), { chimneys: 1, fossil: ['Oljepanna'] }); } finally { await D.require('data/datasets').remove(ds.id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }, 60000);
})();
