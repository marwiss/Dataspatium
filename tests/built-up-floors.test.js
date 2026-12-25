// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A floor and a roof built up in parts are drawn as they were whole (P-2643): the plan, the section and the elevations have the same measures and heights, the
 * section cuts the parts, and what the slab keeps for the way back (its solid, as Reference) is not drawn besides them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const round = (/** @type {any} */ v) => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x)));
  /** @param {string} ifc @param {(id: string) => Promise<any>} fn */
  async function opened(ifc, fn) {
    const ds = await D.require('io/import').run(new File([ifc], 'ritas.ifc'), { format: 'model' }, null, 'Ritas');
    try { return await fn(ds.id); } finally { await D.require('data/datasets').remove(ds.id).catch(() => {}); }
  }
  const definition = { drawings: [{ kind: 'plan', storey: 'Plan 1', cut: 1.2 }, { kind: 'section', axis: 'x', at: 3 }, { kind: 'section', axis: 'y', at: 2 }, { kind: 'elevation', side: 'south' }] };

  for (const [what, name] of [['a floor', 'built-up-slab'], ['a roof', 'built-up-roof']]) test(`built-up-floors: ${what} is in the plan, the sections and the elevation where it was, cut in its parts`, async (assert) => {
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['draw', 'bearbeta', 'step', 'kontrollera'], () => resolve(null))).catch(reject); });
    const files = D.require('tests/fixtures/' + name); const datasets = D.require('data/datasets');
    const drawn = (/** @type {string} */ ifc) => opened(ifc, async (id) => (await D.require('viz/model-sheets').sheetsOf(await datasets.get(id), definition)).sheets.map((/** @type {any} */ x) => round(x.facts)));
    const extent = (/** @type {string} */ ifc) => opened(ifc, async (id) => { const { stats } = await D.require('viz/model-draw').meshesOf(id); let volume = 0; for (const s of stats.values()) volume += s.volume || 0; return volume; });
    const [a, b] = [await drawn(files.whole), await drawn(files.built)]; const seen = JSON.stringify([a, b]);
    const rest = (/** @type {any[]} */ list) => list.map((x) => Object.assign({}, x, { cut: 0, below: 0, beyond: 0, layered: 0, elements: 0 })); assert.deepEqual(rest(b), rest(a), 'measures and heights, ' + seen);
    for (const i of [1, 2]) assert.ok(a[i].cut >= 1 && b[i].cut >= 4, 'the section cuts the parts of the layers, ' + seen);
    const [v, w] = [await extent(files.whole), await extent(files.built)]; assert.ok(v > 0 && Math.abs(v - w) < 0.01 * v, `drawn once: ${w} in parts, ${v} whole`);
  }, 200000);
})();
