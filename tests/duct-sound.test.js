// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the sound from units and fans to the rooms (P-1613): analysis/duct-sound against levels counted by hand, what is missing told
 * as at most, at least or not at all, IFC's places for sound in IFC4 and IFC2X3, the room under a terminal, and the tool Ljud in Analysera.
 * No network calls and no Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = async (/** @type {File} */ file) => (await D.require('io/import').run(file, { format: 'model' }, null, file.name)).id;
  const near = (/** @type {any} */ assert, /** @type {any} */ a, /** @type {number} */ b, /** @type {string} */ what, by = 0.005) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);
  const mod = async () => D.ensure(['draw'], () => D.require('analysis/duct-sound'));
  const drop = async (/** @type {string} */ id) => { await D.require('platform/storage/idb').deleteSetting('duct-sound.' + id).catch(() => {}); await D.require('data/datasets').remove(id); };
  const flat = (/** @type {number} */ v) => Array(8).fill(v); const sum = (/** @type {number[]} */ ...l) => 10 * Math.log10(l.reduce((s, x) => s + 10 ** (x / 10), 0));
  const curve = (/** @type {any} */ m, /** @type {number[]} */ levels, hz = [63, 125, 250, 500, 1000, 2000, 4000, 8000]) => m.add(`IFCPROPERTYTABLEVALUE('SoundCurve',$,(${hz.map((f) => `IFCFREQUENCYMEASURE(${f.toFixed(1)})`).join(',')}),(${levels.map((v) => `IFCSOUNDPOWERMEASURE(${v.toFixed(2)})`).join(',')}),$,$,$,$)`);
  const says = (/** @type {any} */ m, /** @type {number} */ id, /** @type {string} */ set, /** @type {number} */ prop) => m.add(`IFCRELDEFINESBYPROPERTIES('${m.G()}',$,$,$,(#${id}),#${m.add(`IFCPROPERTYSET('${m.G()}',$,'${set}',$,(#${prop}))`)})`);

  /** A fan of 80 dB in every band, 10 m of 200 mm, and a tee with 5 m of 200 mm to Don1 in one room and 2 m of 100 mm and a damper to Don2 over another. */
  function house() {
    const n = D.require('tests/fixtures/flow-net').start('ljud.ifc'); const m = n.m; const big = n.type('Ø200', [0.2]); const small = n.type('Ø100', [0.1]);
    n.part('Fläkt', 'IFCFAN', '', '>ut'); n.run('K1', big, [0, 0, 2.8], 10); n.part('T', 'IFCDUCTFITTING', 'JUNCTION', '<a >b >c'); n.run('K2', big, [10.4, 0, 2.8], 5); n.run('K3', small, [10.2, 0.2, 2.8], 2);
    n.part('Spjäll', 'IFCDAMPER', '', '<a >b'); n.part('Don1', 'IFCAIRTERMINAL', 'DIFFUSER', '<a'); n.part('Don2', 'IFCAIRTERMINAL', 'DIFFUSER', '<a'); n.joins('Fläktut-K1a K1b-Ta Tb-K2a K2b-Don1a Tc-K3a K3b-Spjälla Spjällb-Don2a');
    says(m, n.ids['Fläkt'], 'Pset_SoundGeneration', curve(m, flat(80)));
    const room = (/** @type {number} */ x, /** @type {string} */ name) => m.add(`IFCSPACE('${m.G()}',$,'${name}',$,$,#${m.place(x, 0)},#${m.box(4, 5, 2.6)},$,.ELEMENT.,.INTERNAL.,$)`);
    const rooms = [room(12, '101'), room(0, '102')]; m.aggregate(m.storeys[0], rooms); const one = n.ids.Don1; delete n.ids.Don1; m.contain(rooms[0], [one]);
    return { n, rooms, one, file: () => { const f = n.file(); n.ids.Don1 = one; return f; } };
  }
  const key = (/** @type {any} */ r, /** @type {RegExp} */ re) => { const a = r.asked.find((/** @type {any} */ x) => re.test(x.key)); if (!a) throw new Error(`${re} is not asked for among ${r.asked.map((/** @type {any} */ x) => x.key).join(', ')}`); return a.key; };
  /** What the test's person says of every part: the ducts half a decibel a metre, the damper 20 dB and 3 dB, the terminals 30 dB and 10 dB. */
  function tell(/** @type {any} */ c, /** @type {any} */ r, /** @type {RegExp|null} */ but = null) {
    const all = /** @type {Array<[RegExp, number]>} */ ([[/^loss.*DUCTSEGMENT.*Ø200/, 0.5], [/^loss.*DUCTSEGMENT.*Ø100/, 0.5], [/^loss.*DAMPER/, 3], [/^loss.*AIRTERMINAL/, 10], [/^own.*DAMPER/, 20], [/^own.*AIRTERMINAL/, 30]]);
    for (const [re, v] of all) { const k = key(r, re); if (!but || !but.test(k)) c.parts[k] = { bands: flat(v), source: 'provet' }; } return c;
  }
  // The areas divide as 4 to 1. What the damper sends back divides evenly between two ducts of 200 mm.
  const FAN1 = 80 - 5 + 10 * Math.log10(0.8) - 2.5 - 10; const FAN2 = 80 - 5 + 10 * Math.log10(0.2) - 1 - 3 - 10; const BACK = 20 - 1 + 10 * Math.log10(0.5) - 2.5 - 10;

  test('duct sound: bands, A-weighting and figures as a person writes them (P-1613)', async (assert) => {
    const s = await mod();
    near(assert, s.weight(1000), 0, 'the weight at 1000 Hz', 1e-9); near(assert, s.weight(100), -19.1, 'at 100 Hz', 0.1); near(assert, s.weight(4000), 1, 'at 4000 Hz', 0.1);
    near(assert, s.add([flat(50), flat(50)])[3], 53.0103, 'two equal', 1e-3); assert.deepEqual([s.add([]), s.inA(null)], [null, null]);
    assert.deepEqual([s.bandsOf('1 2 3 4,5 5; 6 7 -8'), s.bandsOf('12'), s.bandsOf('1 2'), s.bandsOf('tyst'), s.bandsOf('')], [[1, 2, 3, 4.5, 5, 6, 7, -8], flat(12), null, null, null]);
    return 'ok';
  });

  test('duct sound: the level in two rooms as counted by hand, and what is missing told as at most, at least or not at all (P-1613)', async (assert) => {
    const s = await mod(); const h = house(); const id = await load(h.file()); const { ids } = h.n;
    try {
      const { net, runs, sizes } = await D.require('analysis/network-checks').read(id, true); const file = await D.require('data/model').original(id); const said = new Map(await D.require('data/ifc-step').soundValues('ljudprov', async () => new Uint8Array(file.bytes), Array.from(net.nodes.keys())));
      assert.deepEqual([said.get(ids['Fläkt']).sound, said.get(ids.Don1).space, said.get(ids.Don2).space], [flat(80), h.rooms[0], undefined]);
      const rooms = new Map([[ids.Don1, { id: 1, name: 'Ett', absorption: 10, volume: 50 }], [ids.Don2, { id: 2, name: 'Två', absorption: null, volume: 80 }]]); const more = { runs, sizes, rooms };
      const bare = s.count(net, said, s.empty(), more); assert.deepEqual(bare.asked.length, 6, bare.asked.map((/** @type {any} */ a) => a.key).join('\n')); assert.ok(bare.rooms.every((/** @type {any} */ r) => r.level === null), 'nothing is assumed');
      const r = s.count(net, said, tell(s.empty(), bare), more); const [one, two] = [1, 2].map((k) => r.rooms.find((/** @type {any} */ x) => x.id === k)); const [d1, d2] = [ids.Don1, ids.Don2].map((k) => r.terminals.find((/** @type {any} */ x) => x.id === k));
      near(assert, d1.level[4], sum(FAN1, BACK, 30), 'out of Don1'); near(assert, d2.level[4], sum(FAN2, 20 - 10, 30), 'out of Don2'); assert.deepEqual(d1.path.map((/** @type {any} */ p) => p.namn), ['Fläkt', 'K1', 'T', 'K2', 'Don1']);
      near(assert, one.bands[4], sum(FAN1, BACK, 30) + 10 * Math.log10(4 / 10), 'in the room'); near(assert, one.level, one.bands[4] + s.inA(flat(0)), 'as dB(A)'); assert.deepEqual([one.sign, one.why, two.level, two.why], ['', [], null, ['noabsorption']]);
      // A reverberation time for all: 0.161 · 80 / 0.5 = 25.76 m². With 1 m to the terminal, 2/4π is added to 4/A.
      const c = Object.assign(tell(s.empty(), bare), { time: 0.5, distance: 1, limit: 60 }); const t2 = s.count(net, said, c, more).rooms.find((/** @type {any} */ x) => x.id === 2); near(assert, t2.absorption, 25.76, 'the absorption', 1e-9); near(assert, t2.bands[4], sum(FAN2, 10, 30) + 10 * Math.log10(4 / 25.76 + 1 / (2 * Math.PI)), 'near the terminal'); assert.equal(t2.verdict, 'within');
      const state = (/** @type {RegExp} */ but, /** @type {number} */ limit) => { const x = s.count(net, said, Object.assign(tell(s.empty(), bare, but), { limit }), more).rooms.find((/** @type {any} */ y) => y.id === 1); return [x.sign, x.verdict, x.why]; };
      assert.deepEqual(state(/^loss.*AIRTERMINAL/, 40), ['≤', '', ['loss']], 'at most so high is not over'); assert.deepEqual(state(/^loss.*AIRTERMINAL/, 90), ['≤', 'within', ['loss']]);
      assert.deepEqual(state(/^own.*AIRTERMINAL/, 40), ['≥', 'over', ['own']]); assert.deepEqual(state(/^own.*AIRTERMINAL/, 90), ['≥', '', ['own']], 'at least so high is not within'); assert.deepEqual(state(/AIRTERMINAL/, 40), ['?', '', ['own', 'loss']]);
      const quiet = new Map(said); quiet.set(ids['Fläkt'], { what: 'IFCFAN' }); const q = s.count(net, quiet, tell(s.empty(), bare), more).rooms.find((/** @type {any} */ x) => x.id === 1); assert.deepEqual([q.sign, q.why], ['≥', ['fan']], 'a fan that says nothing');
    } finally { await drop(id); }
    // A box of two outlets is no mere division: the sound goes on in both, less what is given for the box.
    const b = D.require('tests/fixtures/flow-net').start('box.ifc'); b.part('F', 'IFCFAN', '', '>a'); b.part('B', 'IFCAIRTERMINALBOX', '', '<a >b >c'); b.part('D1', 'IFCAIRTERMINAL', '', '<a'); b.part('D2', 'IFCAIRTERMINAL', '', '<a'); b.joins('Fa-Ba Bb-D1a Bc-D2a'); const box = await load(b.file());
    try { const { net } = await D.require('analysis/network-checks').read(box, true); const told = new Map([[b.ids.F, { sound: flat(70) }], [b.ids.B, { sound: flat(0), damp: flat(6) }], [b.ids.D1, { sound: flat(0), damp: flat(4) }], [b.ids.D2, { sound: flat(0), damp: flat(4) }]]); const x = s.count(net, told, s.empty()); assert.deepEqual(x.asked, []); for (const y of x.terminals) near(assert, y.came[0], sum(60, -4), 'through the box'); } finally { await drop(box); }
    // The same fan to one terminal along two ways: no level is said.
    const n = D.require('tests/fixtures/flow-net').start('ring.ifc'); n.part('F', 'IFCFAN', '', '>a'); n.part('T1', 'IFCDUCTFITTING', 'JUNCTION', '<a >b >c'); n.part('T2', 'IFCDUCTFITTING', 'JUNCTION', '<a <b >c'); n.part('D', 'IFCAIRTERMINAL', '', '<a'); n.joins('Fa-T1a T1b-T2a T1c-T2b T2c-Da'); const ring = await load(n.file());
    try { const { net } = await D.require('analysis/network-checks').read(ring, true); const x = s.count(net, new Map(), s.empty()); assert.ok(x.terminals.length === 1 && x.roomless.length === 1); const loud = s.count(net, new Map([[n.ids.F, { sound: flat(70) }]]), s.empty(), { rooms: new Map([[n.ids.D, { id: 1, name: 'R', absorption: 10, volume: 40 }]]) }).rooms[0]; assert.ok(loud.level === null && loud.sign === '?' && loud.why.includes('ring'), JSON.stringify(loud.why)); } finally { await drop(ring); }
    return 'ok';
  }, 60000);

  test('duct sound: IFC\'s places for sound, and what cannot be read is said (P-1613)', async (assert) => {
    const step = D.require('data/ifc-step'); const read = async (/** @type {string} */ name, /** @type {string} */ text, /** @type {number[]} */ ids) => (await step.soundValues('ljud ' + name, async () => new TextEncoder().encode(text), ids)).map((/** @type {any} */ x) => x[1]);
    const m = D.require('tests/fixtures/small-ifc').start(); const fan = () => m.add(`IFCFAN('${m.G()}',$,'F',$,$,$,$,$,$)`); const [a, b, c, d] = [fan(), fan(), fan(), fan()];
    says(m, a, 'Pset_SoundGeneration', curve(m, [40, 41, 42, 43, 44, 45, 46, 47], [62.5, 125, 250, 500, 1000, 2000, 4000, 8000])); says(m, b, 'Pset_SoundGeneration', curve(m, [1, 2, 3, 4, 5, 6, 7, 8].map((v) => v / 100))); says(m, c, 'Pset_SoundGeneration', curve(m, [40, 41], [500, 1000]));
    m.properties([d], 'Pset_AirTerminalTypeCommon', { HasSoundAttenuator: 'IFCBOOLEAN(.T.)' }); const got = await read('fyra', m.text(), [a, b, c, d]);
    assert.deepEqual(got, [{ what: 'IFCFAN', sound: [40, 41, 42, 43, 44, 45, 46, 47] }, { what: 'IFCFAN', odd: true }, { what: 'IFCFAN', odd: true }, { what: 'IFCFAN', has: true }]);
    const hz = [63, 125, 250, 500, 1000, 2000, 4000, 8000]; const lines = ["#1=IFCFLOWTREATMENTDEVICE('0Ljud00000000000000001',$,'D',$,$,$,$,$);", "#2=IFCFLOWMOVINGDEVICE('0Ljud00000000000000002',$,'F',$,$,$,$,$);", "#3=IFCDUCTSILENCERTYPE('0Ljud00000000000000003',$,'LD1',$,$,(#10),$,$,$,.RECTANGULAR.);", "#4=IFCRELDEFINESBYTYPE('0Ljud00000000000000004',$,$,$,(#1),#3);", "#5=IFCRELDEFINESBYPROPERTIES('0Ljud00000000000000005',$,$,$,(#2),#30);"];
    for (const [at, takes, scale] of /** @type {Array<[number, string, string]>} */ ([[10, 'T', 'DBB'], [30, 'F', 'DBA']])) { lines.push(`#${at}=IFCSOUNDPROPERTIES('0Ljud000000000000000${at}',$,$,$,.${takes}.,.${scale}.,(${hz.map((_f, i) => '#' + (at + 1 + i)).join(',')}));`); hz.forEach((f, i) => lines.push(`#${at + 1 + i}=IFCSOUNDVALUE('0Ljud000000000000001${at + 1 + i}',$,$,$,$,${f}.,IFCREAL(${at + i}.));`)); }
    const old = await read('gammal', ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('a.ifc','2026-12-23T12:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC2X3'));", 'ENDSEC;', 'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n') + '\n', [1, 2]);
    assert.deepEqual(old, [{ what: 'IFCDUCTSILENCER', kind: 'RECTANGULAR', typeName: 'LD1', damp: [10, 11, 12, 13, 14, 15, 16, 17] }, { what: 'IFCFLOWMOVINGDEVICE', sound: [30, 31, 32, 33, 34, 35, 36, 37], heavy: true }]);
    // The room under a point: inside it, or less than a metre above it.
    const s = await mod(); const pos = new Float64Array([0, 0, 0, 4, 0, 0, 4, 4, 0, 0, 4, 0, 0, 0, 3, 4, 0, 3, 4, 4, 3, 0, 4, 3]); const box = { id: 7, pos, ix: [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7] };
    assert.deepEqual([[1, 1, 2], [1, 1, 3.4], [1, 1, 4.5], [1, 1, -1], [5, 1, 2]].map((p) => s.roomAt(p, [box])), [7, 7, null, null, null]);
    return 'ok';
  });

  test('duct sound: the tool Ljud in Analysera takes what is missing and shows each room (P-1613)', async (assert) => {
    const s = await mod(); await D.ensure(['analysera'], () => true); const m = house(); const id = await load(m.file()); const host = document.createElement('div'); document.body.append(host); const saved = /** @type {any[]} */ ([]);
    const q = (/** @type {string} */ x) => /** @type {any} */ (host.querySelector(x)); const { t } = D.require('ui/i18n'); const change = (/** @type {any} */ el, /** @type {string} */ v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    const counts = () => q('[data-dsound-counts]').getAttribute('data-dsound-counts'); const part = (/** @type {string} */ side, /** @type {string} */ cls, /** @type {string} */ v) => { const el = Array.from(host.querySelectorAll('[data-dsound-part]')).find((x) => { const k = x.getAttribute('data-dsound-part') || ''; return k.startsWith(side + '|') && k.includes(cls) && !/** @type {any} */ (x).value; }); assert.ok(el, `${side} ${cls}`); change(el, v); };
    try {
      const ds = await D.require('data/datasets').get(id); const ctx = { ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast }, store: null, shell: null };
      await D.require('ui/analysis/sound-panel').show(ctx, ds, host, { isCurrent: () => true, save: (/** @type {any} */ x) => saved.push(x), mark: () => {} });
      assert.equal(counts(), '2,0,0,0', host.textContent || ''); assert.ok(q('[data-dsound-noabsorption]') && q('[data-dsound-unjudged]'), 'Don1 by its room, Don2 by its place, and no level yet');
      const names = Array.from(host.querySelectorAll('[role="group"]')).map((x) => x.getAttribute('aria-label') || '').join('\n'); assert.ok(!/IFC[A-Z]/.test(names) && names.includes(t('dsound.typ.IFCDAMPER')) && names.includes(`${t('dsound.typ.IFCAIRTERMINAL')} · ${t('dsound.kind.DIFFUSER')}`), 'the parts in the app\'s own words (J168): ' + names);
      change(q('[data-dsound-time]'), '0.5'); change(q('[data-dsound-limit]'), '55'); assert.ok(!q('[data-dsound-noabsorption]') && q('[data-dsound-unsourced]')); change(q('[data-dsound-source]'), 'Projektets ljudkrav');
      part('own', 'DAMPER', '20'); part('own', 'AIRTERMINAL', 'tyst'); assert.ok(host.querySelector('[data-dsound-wrong]:not([hidden])'), 'what cannot be read is said'); const el = /** @type {any} */ (Array.from(host.querySelectorAll('[data-dsound-part]')).find((x) => /^own.*AIRTERMINAL/.test(x.getAttribute('data-dsound-part') || ''))); change(el, '30');
      part('loss', 'DUCTSEGMENT', '0,5'); part('loss', 'DUCTSEGMENT', '0,5'); part('loss', 'DAMPER', '3'); part('loss', 'AIRTERMINAL', '10 10 10 10 10 10 10 10');
      assert.equal(counts(), '2,2,1,0', host.textContent || ''); const kept = await s.choice(id); assert.deepEqual([kept.time, kept.limit, Object.keys(kept.parts).length], [0.5, 55, 6]);
      // 4 × 5 × 2.6 m and half a second: 16.744 m².
      q('[data-dsound-save]').click(); const row = saved[0].rows.find((/** @type {any} */ x) => x[0] === '101'); near(assert, row[1], sum(FAN1, BACK, 30) + 10 * Math.log10(4 / 16.744) + s.inA(flat(0)), 'the saved level', 0.06); assert.deepEqual([saved[0].rows.length, saved[0].columns.length, row.length, row[2]], [2, 14, 14, t('dsound.sign.whole')]);
    } finally { host.remove(); await drop(id); }
    const plain = await load(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 })); try { assert.equal(await s.load(plain), null, 'a house without ventilation'); } finally { await D.require('data/datasets').remove(plain); }
    return 'ok';
  }, 60000);
})();
