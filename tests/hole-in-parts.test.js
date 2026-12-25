// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A hole in a wall whose body is its parts and that has no axis (P-2719): the clash's remedy proposes the step, both engines cut the wall's opening out of its parts,
 * and what the core refuses and notes of it is said in the app's words. Made-up data only (tests/fixtures/wall-of-parts).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const file = () => D.require('tests/fixtures/wall-of-parts');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const idOf = (/** @type {string} */ text, /** @type {string} */ guid) => Number((new RegExp(`#(\\d+)=IFCWALL\\('${guid.replace('$', '\\$')}'`).exec(text) || [])[1]);

  test('hole-in-parts: the hole of a clash becomes a step in a wall of parts without an axis, but not in one with neither', async (assert) => {
    await ready(['kontrollera', 'step']); const r = D.require('analysis/clash-remedy'); const { plain, wall } = file(); const bytes = new TextEncoder().encode(plain);
    const places = await D.require('data/ifc-step').placements(bytes); const f = places[wall]; assert.ok(f, 'the wall has a place'); const [x, y] = [f[3], f[4]];
    const el = { id: idOf(plain, wall), guid: wall, typ: 'IfcWall', vaning: '' }; const storey = (await D.require('data/ifc-step').plan(bytes)).storeys[0]; el.vaning = storey.name;
    const opening = { width: 0.4, height: 0.2, centre: [f[0] + 2 * x, f[1] + 2 * y, f[2] + 1.5], normal: [-y, x, 0], across: [-x, -y, 0], flat: false };
    const want = [{ tool: 'create_opening', args: { wall_id: wall, offset: 1.8, sill: 1.4, width: 0.4, height: 0.2, fill: null, name: null } }];
    assert.deepEqual(await r.holeIn(bytes, null, el, opening), want);
    // The file laid a quarter about the up axis and moved: its (x, y, z) stands at (5 - y, 6 + x, 7 + z) of the host's.
    const [cx, cy, cz] = opening.centre; const turned = Object.assign({}, opening, { centre: [5 - cy, 6 + cx, 7 + cz], normal: [-x, -y, 0], across: [y, -x, 0] });
    assert.deepEqual(await r.holeIn(bytes, [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 5, 7, -6, 1], el, turned), want, 'the same hole in a file placed elsewhere');
    assert.deepEqual(await r.holeIn(bytes, null, el, Object.assign({}, opening, { across: [-y, x, 0], normal: [x, y, 0] })), [], 'not across the wall\'s own direction');
    const bare = new TextEncoder().encode(plain.replace(/^#\d+=IFCRELAGGREGATES\([^\n]*#83,[^\n]*\n/m, '')); assert.ok(bare.length < bytes.length); assert.deepEqual(await r.holeIn(bare, null, el, opening), [], 'a wall with neither an axis nor parts is cut by hand');
  }, 60000);

  test('hole-in-parts: both engines cut the opening of the wall out of its parts', async (assert) => {
    await ready(['draw']); const { plain, cut, wall } = file(); const ifc = D.require('engines/ifc');
    try {
      const got = []; for (const engine of ['ifclite', 'web-ifc']) for (const text of [plain, cut]) {
        const names = new Map(Array.from(text.matchAll(/#(\d+)=IFCWALL\('([^']*)',\$,'([^']*)'/g), (m) => [Number(m[1]), m[2] === wall ? 'whole' : m[3]]));
        const { stats } = await ifc.meshes(new TextEncoder().encode(text), { engine }); const volume = Object.fromEntries(stats.filter((/** @type {any[]} */ s) => names.has(s[0])).map((/** @type {any[]} */ s) => [names.get(s[0]), Math.round(s[2] * 1000) / 1000]));
        got.push([engine, text === cut ? 'cut' : 'plain', volume]);
      }
      const want = (/** @type {string} */ engine) => [[engine, 'plain', { Innerdel: 1.5, Ytterdel: 3 }], [engine, 'cut', { Innerdel: 1.4, Ytterdel: 2.8 }]];
      assert.deepEqual(got, want('ifclite').concat(want('web-ifc')));
    } finally { ifc.terminate(); }
  }, 120000);

  test('hole-in-parts: what the core refuses and notes of such a hole is said in the app\'s words', async (assert) => {
    await ready(['ai']); const words = D.require('ai/core-words'); const t = D.t; const w = "IfcWall #83 'V1'";
    for (const [text, key, values] of /** @type {Array<[string, string, any]>} */ ([
      [`the opening lies outside the parts of wall ${w}, which reach from 0 to 5 m along it and from 0 to 3 m up`, 'outside', { wall: w, from: '0', to: '5', low: '0', high: '3' }],
      [`the parts of wall ${w} do not lie along the wall's own x axis, which an opening is measured along`, 'turned', { wall: w }],
      [`the shape of IfcWall #30 'Del', a part of wall ${w}, cannot be read, so the app cannot tell how thick the wall is`, 'part', { part: "IfcWall #30 'Del'", wall: w }],
    ])) { const got = words.wordsOf(text); assert.ok(got !== t('core.err.unsaid', { error: text }), text); assert.ok(!/\b(?:the opening lies|parts of wall|a part of wall)\b/.test(got) && got.includes('V1'), got); assert.equal(got.split(' ')[0], t('core.err.built.hole.' + key, values).split(' ')[0]); }
    const note = words.noteOf(`the base quantities of the parts of wall ${w} are from before the opening; compute_quantities measures them anew`); assert.ok(/V1/.test(note) && !/compute_quantities|base quantities/.test(note), note);
  });
})();
