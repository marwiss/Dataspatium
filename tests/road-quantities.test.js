// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Quantities along a road (analysis/road-quantities, P-1943): a body in a bend is parted along the line and not the chord, the
 * stretches add up to the whole, an open shape is told whole, and the tool in Analysera with the file's and the shape's volumes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = async () => D.ensure(['road', 'model'], () => ({ alignment: D.require('data/alignment'), quantities: D.require('analysis/road-quantities') }));
  const near = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-6) => Math.abs(a - b) <= eps;
  /** A line of one element, with its station at the beginning. @param {any} alignment @param {any} g @param {number} station */
  const lineOf = (alignment, g, station) => alignment.lineOf({ horizontal: [Object.assign({ x: 1000, y: 2000, direction: 0.4, k0: 0, k1: 0, centre: null }, g)], vertical: [], cant: [], gauge: null, frame: null, referents: [{ at: 0, station, falling: false }], shared: null });
  /** A body beside a line, from one distance to another, between two side measures, as triangles. */
  function body(/** @type {any} */ line, /** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ right, /** @type {number} */ left, height = 0.5, pieces = 60, open = false) {
    const at = (/** @type {number} */ i, /** @type {number} */ off, /** @type {number} */ z) => { const q = line.at(from + (to - from) * i / pieces); return [q.x - Math.sin(q.heading) * off, q.y + Math.cos(q.heading) * off, 50 + z]; }; const out = /** @type {number[][]} */ ([]); const quad = (/** @type {number[][]} */ ...p) => out.push(p[0], p[1], p[2], p[0], p[2], p[3]);
    const ring = (/** @type {number} */ i) => [at(i, right, 0), at(i, left, 0), at(i, left, height), at(i, right, height)];
    for (let i = 0; i < pieces; i++) { const [a, b] = [ring(i), ring(i + 1)]; for (let k = open ? 2 : 0; k < 4; k++) quad(a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]); }
    if (!open) { const [a, b] = [ring(0), ring(pieces)]; quad(a[3], a[2], a[1], a[0]); quad(b[0], b[1], b[2], b[3]); }
    return out;
  }
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ timeoutMs, /** @type {string} */ label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }

  test('road quantities: a body is parted along the line at even stations, also in a bend, and the parts add up to the whole (P-1943)', async (assert) => {
    const { alignment, quantities } = await load(); const of = (/** @type {any} */ line, /** @type {number[][]} */ corners, step = 20) => { const at = quantities.stretches(line, step); return quantities.part(corners, (p) => quantities.along(line, p), at.binOf, at.startOf); };
    const straight = lineOf(alignment, { type: 'LINE', length: 100 }, 1005); const at = quantities.stretches(straight, 20); assert.deepEqual([at.startOf(0), at.startOf(1), at.startOf(2), at.startOf(5), at.last].map((v) => Math.round(v)), [0, 15, 35, 95, 5], 'even stations');
    const box = of(straight, body(straight, 0, 100, -3, 3, 0.5, 1)); assert.equal(box.why, ''); assert.ok(near(box.volume, 300) && near(box.area, 600), `${box.volume} ${box.area}`); assert.deepEqual(Array.from(box.parts.values(), (x) => Math.round(x.volume * 1000) / 1000), [45, 60, 60, 60, 60, 15]);
    const bend = lineOf(alignment, { type: 'CIRCULARARC', length: 100, k0: 1 / 100, k1: 1 / 100 }, 0); const inner = of(bend, body(bend, 0, 100, 2, 6, 0.5, 100)); const outer = of(bend, body(bend, 0, 100, -6, -2, 0.5, 100));
    assert.equal(inner.parts.size, 5); for (const x of inner.parts.values()) assert.ok(near(x.volume, 20 * 4 * 0.5 * 0.96, 0.005) && near(x.length, 20, 1e-6), JSON.stringify(x)); for (const x of outer.parts.values()) assert.ok(near(x.volume, 20 * 4 * 0.5 * 1.04, 0.005), JSON.stringify(x));
    for (const b of [box, inner, outer]) assert.ok(near(Array.from(b.parts.values()).reduce((a, x) => a + x.volume, 0), b.volume, 1e-9), 'the sum');
    const past = of(straight, body(straight, 0, 100, -3, 3, 0.5, 1).map((p) => [p[0] + 10 * Math.cos(0.4), p[1] + 10 * Math.sin(0.4), p[2]])); assert.ok(near(/** @type {any} */ (past.parts.get(6)).volume, 30, 1e-6) && near(past.volume, 300), JSON.stringify(Array.from(past.parts)));
    const lean = of(straight, body(straight, 0, 100, -3, 3, 0.5, 1).map((p) => { const d = (50 - p[2]) * 0.004 + 0.002; return [p[0] + d * Math.cos(0.4), p[1] + d * Math.sin(0.4), p[2]]; })); assert.deepEqual([Array.from(lean.parts.keys()), near(lean.volume, 300, 1e-3)], [[0, 1, 2, 3, 4, 5], true], 'an end that leans 2 mm past the line stands in the last stretch');
    assert.equal(of(straight, body(straight, 0, 100, -3, 3, 0.5, 4, true)).why, 'open'); const flipped = body(straight, 0, 100, -3, 3); for (let i = 0; i < flipped.length; i += 3) [flipped[i], flipped[i + 1]] = [flipped[i + 1], flipped[i]]; assert.ok(near(of(straight, flipped).volume, 300), 'turned inside out');
    return 'ok';
  });

  test('road quantities: the stretches of a model\'s layers add up to the volumes of the file, and one that is off is told (P-1943)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]); const { quantities } = await load(); await D.ensure(['import']); const text = D.require('tests/fixtures/road-fixture').text(1);
    const read = async (/** @type {string} */ s, /** @type {string} */ name) => { const ds = await D.require('io/import').run(new File([s], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds; }; const total = (/** @type {any} */ r, k = 'volume') => r.items.reduce((/** @type {number} */ a, /** @type {any} */ x) => a + (x[k] || 0), 0);
    try {
      const ds = await read(text, 'Infart'); const whole = await quantities.run(ds.id, { step: 0 }); const by20 = await quantities.run(ds.id, { step: 20 }); const shape = await quantities.run(ds.id, { step: 20, geometry: true }); const objects = (text.match(/=IFC(COURSE|PAVEMENT|KERB|EARTHWORKSFILL|EARTHWORKSCUT)\(/g) || []).length;
      assert.ok(whole.objects > 1 && whole.objects <= objects, `${whole.objects} of ${objects}`); assert.ok(total(whole) > 1 && near(total(whole), total(by20), 1e-6 * total(whole)), `${total(whole)} ${total(by20)}`); assert.ok(near(total(by20), total(shape), 0.02 * total(shape)), `the file's ${total(by20)}, the shape's ${total(shape)}`);
      assert.deepEqual([by20.wholes, by20.differs, by20.skipped], [[], [], 0], JSON.stringify([by20.wholes, by20.differs])); assert.equal(new Set(by20.items.map((x) => x.stretch)).size, 5, '85 m in stretches of 20'); for (const x of by20.items) assert.ok(x.length <= 20.001 && x.length > 4.9, String(x.length));
      // The same file with a volume of its own for one layer, a tenth too much, and the loose one beside it.
      const layer = shape.items.length && Number((/^#(\d+)=IFCCOURSE\(/m.exec(text) || /^#(\d+)=IFCPAVEMENT\(/m.exec(text) || [])[1]); const one = await D.require('analysis/element-quantities').some(ds.id, [layer]); const v = one.get(layer).volume; const guid = (/** @type {string} */ c) => '1' + c.repeat(21);
      const added = `#900001=IFCQUANTITYVOLUME('LooseVolume',$,$,${(v * 1.5).toFixed(6)},$);\n#900002=IFCQUANTITYVOLUME('Volume',$,$,${(v * 1.1).toFixed(6)},$);\n#900003=IFCELEMENTQUANTITY('${guid('A')}',$,'Qto_CourseBaseQuantities',$,$,(#900001,#900002));\n#900004=IFCRELDEFINESBYPROPERTIES('${guid('B')}',$,$,$,(#${layer}),#900003);\n`;
      const k = text.lastIndexOf('ENDSEC;'); const off = (await read(text.slice(0, k) + added + text.slice(k), 'Fel')).id; const told = await quantities.run(off, { step: 50 }); assert.equal(told.differs.length, 1, JSON.stringify(told.differs)); assert.deepEqual([told.differs[0].id, told.differs[0].quantity], [layer, 'Volume']);
      assert.ok(near(total(told), total(by20) + v * 0.1, 1e-4 * total(by20)) && near(total(told, 'loose'), v * 1.5, 1e-4 * v), `${total(told)} ${total(told, 'loose')}`); assert.equal(told.measured, told.objects - 1); const picked = (await D.require('analysis/element-quantities').fromFile(off, [layer])).get(layer); assert.ok(near(picked.volym, v * 1.1, 1e-4 * v), 'the take-off counts the volume in the ground');
      return `${whole.objects} objects, ${total(whole).toFixed(2)} m³`;
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 60000);

  test('road quantities: a pavement and its courses are counted once (P-1948)', async (assert) => {
    const datasets = D.require('data/datasets'); const { quantities } = await load(); await D.ensure(['import']); const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/pavement-fixture').text], 'Belaggning.ifc'), { format: 'model' }, null, 'Beläggning');
    try {
      const got = await quantities.run(ds.id, { step: 20 }); const engine = (await datasets.ensureOpen(ds.id)).engine; const whole = Number((await engine.exec("select q.varde from _quantities q join data d on d.id = q.id where d.typ = 'IfcPavement' and q.namn = 'GrossVolume'"))[0].values[0][0]);
      const sum = got.items.reduce((/** @type {number} */ a, /** @type {any} */ x) => a + (x.volume || 0), 0); assert.equal(got.objects, 3, 'the courses, not the pavement'); assert.ok(near(sum, whole, 0.01 * whole), `${sum} ${whole}`);
    } finally { await datasets.remove(ds.id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
    return 'ok';
  }, 60000);

  test('road quantities: the tool in Analysera divides by the length chosen and by road part (P-1943)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]); await load(); await D.ensure(['import', 'analysera']); const fixture = D.require('tests/fixtures/road-fixture');
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      const ds = await D.require('io/import').run(new File([fixture.text(1)], 'Infart.ifc'), { format: 'model' }, null, 'Infart'); made.push(ds.id); history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset'); shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'road' } }); shell.activate('analysera');
      const table = async (/** @type {(columns: string[]) => boolean} */ fits, /** @type {string} */ label) => waitFor(() => { const el = /** @type {any} */ (root.querySelector('[data-model-result="road"] dm-table')); return el && el.rowCount && fits(el.columns.map((/** @type {any} */ c) => c.key)) ? el : null; }, 30000, label);
      const long = (await table((c) => c.includes('fran'), 'the stretches')).rowCount; const text = /** @type {Element} */ (root.querySelector('.dm-tool-result')).textContent || ''; assert.ok(!/road\.qty\.|model\.tool\.road|undefined|NaN/.test(text), text.slice(0, 600));
      const select = /** @type {Element} */ (root.querySelector('[data-road-qty-step]')); const box = /** @type {HTMLSelectElement} */ (select.matches('select') ? select : select.querySelector('select')); box.value = '0'; box.dispatchEvent(new Event('change', { bubbles: true }));
      assert.ok((await table((c) => !c.includes('fran'), 'a row for each road part')).rowCount < long);
      return 'ok';
    } finally { root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);
})();
