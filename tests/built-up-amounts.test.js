// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A wall, a floor and a roof of layers hold as much built up in their parts as whole (P-2643): per material the same volume, mass and climate, the frame's layer
 * shared between its members and what lies between them, by the quantities the file says and, where it says none, by the shapes. IFC's base quantities give
 * a covering and an insulation no volume, so a sum of NetVolume alone would be less than what is there.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  /** The model's quantity sets tied to nothing, as in a file that was written without them. @param {string} ifc */
  const without = (ifc) => { const sets = new Set(Array.from(ifc.matchAll(/^#(\d+)=IFCELEMENTQUANTITY\(/gm), (m) => m[1])); return ifc.split('\n').filter((l) => !(l.includes('=IFCRELDEFINESBYPROPERTIES(') && sets.has((/#(\d+)\);\s*$/.exec(l) || [])[1]))).join('\n'); };
  const NAMES = ['puts', 'gips', 'mineralull', 'tegel', 'parkett', 'spånskiva', 'råspont', 'takplåt', 'c24'];
  // Made-up resources, one a material, so that no proposal decides.
  const db = { resources: NAMES.map((name, i) => ({ id: 'r' + i, name, unit: 'kg', density: 100 * (i + 1), categories: [], a1a3: { typical: 0.1 * (i + 1), conservative: 0.1 * (i + 1) }, a4: 0, a5: 0 })) };
  const choices = Object.fromEntries(NAMES.map((name, i) => ['m:' + name, 'r' + i]));

  /** What a model holds per material, and all its volume in a take-off. @param {string} ifc */
  async function held(ifc) {
    const climate = D.require('analysis/climate'); const ds = await D.require('io/import').run(new File([ifc], 'mangd.ifc'), { format: 'model' }, null, 'Mängd');
    try {
      const data = await climate.gather(ds.id, { all: true }); const rows = climate.compute(data.posts, { db, choices }); const of = /** @type {Record<string, any>} */ ({});
      for (const r of rows.filter((/** @type {any} */ x) => x.key.startsWith('m:'))) { const x = of[r.key.slice(2)] = of[r.key.slice(2)] || { volume: 0, mass: 0, climate: 0, missing: 0 }; for (const [k, v] of [['volume', r.volume], ['mass', r.mass], ['climate', r.gwp && r.gwp.a1a3]]) if (typeof v === 'number') x[k] += v; else x.missing++; }
      const off = await D.require('analysis/element-quantities').takeoff(ds.id, { groups: ['material'], category: 'byggdel' }); const at = off.columns.findIndex((/** @type {any} */ c) => c.name === 'volym_m3');
      return { of, total: off.rows.reduce((/** @type {number} */ s, /** @type {any[]} */ r) => s + (r[at] || 0), 0), rows: off.rows };
    } finally { await D.require('data/datasets').remove(ds.id).catch(() => {}); }
  }

  for (const [what, name] of [['a wall', 'built-up-wall'], ['a floor', 'built-up-slab'], ['a roof', 'built-up-roof']]) test(`built-up-amounts: ${what} holds as much in parts as whole, with the file's quantities and without`, async (assert) => {
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['draw', 'bearbeta', 'step', 'kontrollera'], () => resolve(null))).catch(reject); });
    const files = D.require('tests/fixtures/' + name); const near = (/** @type {number} */ a, /** @type {number} */ b, /** @type {string} */ text) => assert.ok(b > 0 && Math.abs(a - b) <= 0.01 * b, `${text}: ${a} in parts, ${b} whole`);
    for (const bare of [false, true]) {
      const [whole, built] = [await held(bare ? without(files.whole) : files.whole), await held(bare ? without(files.built) : files.built)]; const how = bare ? 'measured' : 'by the file'; const seen = `${how} ${JSON.stringify([whole, built])}`;
      assert.deepEqual(Object.values(whole.of).concat(Object.values(built.of)).filter((x) => x.missing), [], 'every post has its amounts, ' + seen);
      assert.deepEqual(Object.keys(built.of).sort(), Object.keys(whole.of).concat('c24').sort(), seen);
      for (const m of Object.keys(whole.of)) if (m !== 'mineralull') for (const k of ['volume', 'mass', 'climate']) near(built.of[m][k], whole.of[m][k], `${m} ${k}, ${how}`);
      // The layer the frame stands in: its members and what lies between them are the layer together.
      near(built.of.mineralull.volume + built.of.c24.volume, whole.of.mineralull.volume, 'the frame\'s layer, ' + how); assert.ok(built.of.c24.volume > 0.03 * whole.of.mineralull.volume && built.of.c24.volume < 0.4 * whole.of.mineralull.volume, seen);
      near(built.of.c24.mass, built.of.c24.volume * 900, 'the members\' mass'); near(built.of.mineralull.mass, built.of.mineralull.volume * 300, 'the insulation\'s mass');
      near(built.total, whole.total, 'the take-off, ' + how + ' ' + seen);
    }
  }, 200000);
})();
