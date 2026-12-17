// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the two IFC engines side by side (engines/ifc, F558, F561 a): IFClite's classic script is the one tools/wrap_assets.py
 * makes from the version whose WebAssembly the engine pins; web-ifc is the engine until IFClite is chosen, an unknown engine is
 * refused and a chosen IFClite that is not fetched falls back to web-ifc. With IFClite fetched (cached, or `?ifc=ifclite`, which
 * fetches it) both engines mesh the hand-written building, also with rooms and far from the origin, and must agree: the same
 * elements, the same boxes in the model's own coordinates, areas and volumes, the same rooms and the same clashes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const engine = D.require('engines/ifc');
  const fixtures = D.require('tests/fixtures/ifc');
  const idb = D.require('platform/storage/idb');
  const encode = (s) => new TextEncoder().encode(s);
  /** The fixture 6 400 km east, 150 km north and 10 m up: far enough for IFClite to move it to the origin. */
  const farText = () => fixtures.ifcText().replace('#1017=IFCCARTESIANPOINT((0.,0.,0.));', '#1017=IFCCARTESIANPOINT((6400000000.,150000000.,10000.));');
  /** A point of the view in the model's own coordinates (Z up): the coordination matrix undone, then (x, y, z) → (x, -z, y). */
  function toModel(m, p) {
    const w = m ? [p[0] - m[12], p[1] - m[13], p[2] - m[14]] : p;
    return [w[0], -w[2], w[1]];
  }
  async function liteThere() { return /[?&]ifc=ifclite\b/.test(location.search) || (await engine.ready()); }

  test('ifc engines: IFClite is our tool\'s classic script of the version whose WebAssembly is pinned', async (assert) => {
    const lib = D.assets.libraries()['ifc-lite'];
    assert.ok(lib && lib.license === 'MPL-2.0', 'IFClite is listed with its licence');
    assert.equal(lib.version, engine.LITE_VERSION, 'the script and the WebAssembly are of one version');
    assert.ok(engine.LITE_WASM.urls[0].includes('@ifc-lite/wasm@' + engine.LITE_VERSION + '/pkg-core/') && /^[0-9a-f]{64}$/.test(engine.LITE_WASM.sha256), 'the WebAssembly is pinned by version and SHA-256');
    const text = await D.assets.loadText('ifc-lite/ifc-lite.js');
    assert.ok(text.startsWith('/* This Source Code Form is subject to the terms of the Mozilla Public'), 'the MPL notice comes first');
    assert.ok(text.includes("Changed by Dataspatium's tools/wrap_assets.py from @ifc-lite/wasm " + engine.LITE_VERSION), 'and the line that says what changed');
    assert.ok(!/^\s*(import|export)\s/m.test(text) && !text.includes('import.meta'), 'no module syntax is left');
    return 'ok';
  });

  test('ifc engines: web-ifc until IFClite is chosen; an unknown engine is refused; IFClite not fetched falls back', async (assert) => {
    const before = await idb.getSetting('ifc.engine', null);
    try {
      if (!/[?&]ifc=/.test(location.search)) {
        await idb.deleteSetting('ifc.engine');
        assert.equal(await engine.engine(), 'web-ifc', 'web-ifc is the default');
      }
      let refused = '';
      try { await engine.setEngine('nope'); } catch (err) { refused = String(err.message); }
      assert.ok(refused.includes('Unknown IFC engine'), refused);
      refused = '';
      try { await engine.meshes(encode(fixtures.ifcText()), { engine: 'nope' }); } catch (err) { refused = String(err.message); }
      assert.ok(refused.includes('Unknown IFC engine'), 'a call that names an unknown engine is refused: ' + refused);
      if (await liteThere()) return 'ok (IFClite fetched: no fallback to test)';
      await idb.setSetting('ifc.engine', 'ifclite');
      assert.equal(await engine.engine(), 'ifclite');
      const out = await engine.meshes(encode(fixtures.ifcText()), {});
      engine.release();
      assert.equal(out.elements, 5, 'web-ifc drew the model');
      assert.equal(engine.fallback(), 'ifclite', 'and the fallback is known');
      return 'ok';
    } finally {
      if (before === null) await idb.deleteSetting('ifc.engine'); else await idb.setSetting('ifc.engine', before);
    }
  }, 60000);

  test('ifc engines: web-ifc and IFClite agree on elements, boxes, areas, volumes, rooms and clashes', async (assert) => {
    if (!(await liteThere())) return 'skipped: IFClite not fetched (run with ?ifc=ifclite)';
    const notes = [];
    for (const [name, text] of [['plain', fixtures.ifcText()], ['rooms', fixtures.ifcText({ spaces: true, far: true })], ['far', farText()]]) {
      const t0 = performance.now();
      const a = await engine.meshes(encode(text), { engine: 'web-ifc' });
      const t1 = performance.now();
      const b = await engine.meshes(encode(text), { engine: 'ifclite' });
      const t2 = performance.now();
      for (const m of [a.coordination, b.coordination]) {
        if (m) assert.ok([0, 1, 2, 4, 5, 6, 8, 9, 10].every((i, k) => Math.abs(m[i] - [1, 0, 0, 0, 1, 0, 0, 0, 1][k]) < 1e-9), name + ': the coordination is a move only');
      }
      const sa = new Map(a.stats.map((s) => [s[0], s])); const sb = new Map(b.stats.map((s) => [s[0], s]));
      assert.deepEqual(Array.from(sb.keys()).sort((x, y) => x - y), Array.from(sa.keys()).sort((x, y) => x - y), name + ': the same elements');
      for (const [id, s] of sa) {
        const o = sb.get(id);
        if (!o) continue;
        const lo = [toModel(a.coordination, s[3]), toModel(b.coordination, o[3])]; const hi = [toModel(a.coordination, s[4]), toModel(b.coordination, o[4])];
        const off = Math.max(...[0, 1, 2].map((k) => Math.max(Math.abs(Math.min(lo[0][k], hi[0][k]) - Math.min(lo[1][k], hi[1][k])), Math.abs(Math.max(lo[0][k], hi[0][k]) - Math.max(lo[1][k], hi[1][k])))));
        assert.ok(off < 2e-3, `${name}: #${id} lies in the same box (off by ${off.toFixed(4)} m)`);
        assert.ok(Math.abs(s[1] - o[1]) < 1e-3 * Math.max(1, s[1]) && Math.abs(s[2] - o[2]) < 1e-3 * Math.max(1, s[2]), `${name}: #${id} area ${s[1]} / ${o[1]}, volume ${s[2]} / ${o[2]}`);
      }
      notes.push(`${name} ${Math.round(t1 - t0)}/${Math.round(t2 - t1)} ms`);
    }
    const roomsText = encode(fixtures.ifcText({ spaces: true }));
    const ra = await engine.spaces(roomsText, { engine: 'web-ifc' }); const rb = await engine.spaces(roomsText, { engine: 'ifclite' });
    assert.deepEqual(rb.map((r) => r.id).sort(), ra.map((r) => r.id).sort(), 'the same rooms');
    for (const r of ra) {
      const o = rb.find((x) => x.id === r.id);
      assert.ok(o && Math.abs(o.z[0] - r.z[0]) < 1e-3 && Math.abs(o.z[1] - r.z[1]) < 1e-3, `room #${r.id} spans the same heights: ${r.z} / ${o && o.z}`);
    }
    const bytes = encode(fixtures.ifcText());
    const pairsOf = (res) => res.clashes.map((c) => [c.a, c.b].map((x) => String(x && x.id !== undefined ? x.id : x)).sort().join('-')).sort();
    const ca = await engine.clash([{ bytes, a: null, b: null }], { mode: 'clearance', clearance: 0.5 }, { engine: 'web-ifc' });
    const cb = await engine.clash([{ bytes, a: null, b: null }], { mode: 'clearance', clearance: 0.5 }, { engine: 'ifclite' });
    engine.release();
    assert.equal(cb.a, ca.a, 'the same elements are tried');
    assert.deepEqual(pairsOf(cb), pairsOf(ca), 'and the same pairs clash');
    return notes.join(', ') + `, ${ca.clashes.length} clashes`;
  }, 180000);
  test('ifc engines: the card Jämför motorerna finds elements of one engine only, other boxes and other measures', async (assert) => {
    const { compare } = D.require('ui/kinds/engine-compare-card');
    const tri = (n) => ({ index: new Uint32Array(n * 3) });
    // Stats rows: id, area, volume, min, max (the view's frame, Y up).
    const a = { coordination: null, batches: [tri(10)], stats: [[1, 10, 2, [0, 0, 0], [1, 1, 1]], [2, 5, 1, [0, 0, 0], [1, 1, 1]], [3, 4, 1, [0, 0, 0], [1, 1, 1]], [4, 1, 1, [0, 0, 0], [1, 1, 1]]] };
    // IFClite moved this model by 1000 m east: the same places once the coordination is undone.
    const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1000, 0, 0, 1];
    const b = { coordination: m, batches: [tri(12)], stats: [[1, 10, 2, [-1000, 0, 0], [-999, 1, 1]], [2, 5, 1, [-1000, 0, 0.01], [-999, 1, 1.01]], [3, 4.2, 1, [-1000, 0, 0], [-999, 1, 1]], [5, 1, 1, [-1000, 0, 0], [-999, 1, 1]]] };
    const r = compare(a, b);
    assert.equal(r.same, 1, 'one element is the same after the move');
    assert.deepEqual(r.onlyA, [4]); assert.deepEqual(r.onlyB, [5]);
    assert.deepEqual(r.moved.map((x) => x.id), [2], 'a box 10 mm off is another box');
    assert.ok(Math.abs(r.moved[0].off - 0.01) < 1e-9, String(r.moved[0].off));
    assert.deepEqual(r.measured.map((x) => x.id), [3], 'an area 5 % off is another measure');
    assert.deepEqual(r.triangles, [10, 12]); assert.deepEqual(r.elements, [4, 4]);
    const el = D.require('ui/kinds/engine-compare-card').card({ ui: { icon: D.require('ui/icons').icon, button: D.require('ui/basic').button, toast: { show() {} } }, shell: { log() {} } }, { id: 'none' });
    assert.ok(el.querySelector('[data-engine-compare-run]'), 'the card has its button');
    return 'ok';
  });

  test('ifc engines: Komponenter has the engine under Fler alternativ', async (assert) => {
    const settings = D.require('ui/settings/network');
    const el = await settings.componentsCard({ ui: { icon: D.require('ui/icons').icon, button: D.require('ui/basic').button, toast: { show() {} } }, shell: { log() {} } }, () => {});
    const sel = el.querySelector('details.dm-more [data-ifc-engine]');
    assert.ok(sel, 'the choice is under Fler alternativ');
    assert.deepEqual(sel.options.map((o) => o.value), ['web-ifc', 'ifclite']);
    assert.equal(sel.value, (await idb.getSetting('ifc.engine', null)) || 'web-ifc', 'it shows the saved engine');
    return 'ok';
  });
})();
