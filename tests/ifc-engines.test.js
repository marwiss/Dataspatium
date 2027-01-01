// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the two IFC engines side by side (engines/ifc, F558, F561 a, F569 b): IFClite's classic script is the one
 * tools/wrap_assets.py makes from the version whose WebAssembly comes with the app; IFClite is the default, web-ifc a choice and an
 * unknown engine is refused. Both engines mesh the hand-written building, also with rooms and far from the origin, and must agree:
 * the same elements, the same boxes in the model's own coordinates, areas and volumes, the same rooms and the same clashes.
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

  test('ifc engines: IFClite is our tool\'s classic script and the WebAssembly of one version, both in the app', async (assert) => {
    const lib = D.assets.libraries()['ifc-lite'];
    assert.ok(lib && lib.license === 'MPL-2.0', 'IFClite is listed with its licence');
    assert.equal(lib.version, engine.LITE_VERSION, 'the script and the engine are of one version');
    assert.ok(lib.direct.includes('THIRD_PARTY_NOTICES.txt'), 'the licence texts of the crates in its WebAssembly come with it');
    const wasm = new Uint8Array(/** @type {ArrayBuffer} */ (await D.assets.load('ifc-lite/ifc-lite_bg.wasm')));
    assert.deepEqual(Array.from(wasm.slice(0, 4)), [0, 97, 115, 109], 'the WebAssembly comes with the app');
    assert.ok(wasm.length > 6000000, 'whole: ' + wasm.length);
    const text = await D.assets.loadText('ifc-lite/ifc-lite.js');
    assert.ok(text.startsWith('/* This Source Code Form is subject to the terms of the Mozilla Public'), 'the MPL notice comes first');
    assert.ok(text.includes("Changed by Dataspatium's tools/wrap_assets.py from @ifc-lite/wasm " + engine.LITE_VERSION), 'and the line that says what changed');
    assert.ok(!/^\s*(import|export)\s/m.test(text) && !text.includes('import.meta'), 'no module syntax is left');
    return 'ok';
  });

  test('ifc engines: IFClite by default, web-ifc when chosen; an unknown engine is refused', async (assert) => {
    const before = await idb.getSetting('ifc.engine', null);
    try {
      if (!/[?&]ifc=/.test(location.search)) {
        await idb.deleteSetting('ifc.engine');
        assert.equal(await engine.engine(), 'ifclite', 'IFClite is the default');
        assert.equal(await engine.engineKey(), 'ifclite:' + (await engine.detail()), 'and the 3D view keys its meshes on it');
        await engine.setEngine('web-ifc');
        assert.equal(await engine.engine(), 'web-ifc', 'web-ifc when chosen');
        const out = await engine.meshes(encode(fixtures.ifcText()), {});
        engine.release();
        assert.equal(out.elements, 5, 'and web-ifc draws the model');
      }
      let refused = '';
      try { await engine.setEngine('nope'); } catch (err) { refused = String(err.message); }
      assert.ok(refused.includes('Unknown IFC engine'), refused);
      refused = '';
      try { await engine.meshes(encode(fixtures.ifcText()), { engine: 'nope' }); } catch (err) { refused = String(err.message); }
      assert.ok(refused.includes('Unknown IFC engine'), 'a call that names an unknown engine is refused: ' + refused);
      return 'ok';
    } finally {
      if (before === null) await idb.deleteSetting('ifc.engine'); else await idb.setSetting('ifc.engine', before);
    }
  }, 60000);

  test('ifc engines: a meshing that is stopped ends at once, and only its own (P-251)', async (assert) => {
    const bytes = encode(fixtures.ifcText({ walls: 400 }));
    for (const [name, workers] of /** @type {Array<[string, number]>} */ ([['ifclite', 1], ['ifclite', 3], ['web-ifc', 1]])) {
      const whole = (await engine.meshes(bytes, { engine: name, workers })).elements;
      const stop = new AbortController(); let said = '';
      const waiting = engine.meshes(bytes, { engine: name, workers, signal: stop.signal }).catch((err) => { said = err.name; });
      setTimeout(() => stop.abort(), 5); await waiting;
      assert.equal(said, 'AbortError', `${name}, ${workers} workers`);
      assert.equal((await engine.meshes(bytes, { engine: name, workers })).elements, whole, 'and the next one is whole');
    }
    // Two wait for the same worker: the one that is stopped leaves the other's answer.
    const stop = new AbortController(); let said = '';
    const kept = engine.meshes(bytes, { engine: 'ifclite' }); const left = engine.meshes(bytes, { engine: 'ifclite', signal: stop.signal }).catch((err) => { said = err.name; });
    setTimeout(() => stop.abort(), 5);
    assert.ok((await kept).elements >= 400); await left;
    assert.equal(said, 'AbortError');
    const before = new AbortController(); before.abort();
    await engine.meshes(bytes, { engine: 'ifclite', signal: before.signal }).then(() => assert.ok(false), (err) => assert.equal(err.name, 'AbortError'));
    engine.terminate();
    return 'ok';
  }, 120000);

  test('ifc engines: Avbryt in the 3D view stops the drawing of a large model, which can begin again (P-251)', async (assert) => {
    const datasets = D.require('data/datasets'); const root = document.createElement('div'); const made = [];
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const until = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); } };
    const real = engine.meshes; let stopped = 0;
    try {
      const ds = await D.require('io/import').run(new File([fixtures.ifcText({ walls: 2, name: 'stor.ifc' })], 'stor.ifc'), { format: 'model' }, null, 'Stort hus'); made.push(ds.id);
      // A model that never gets done, until it is stopped.
      engine.meshes = (_bytes, o) => new Promise((_resolve, reject) => { if (o.signal) o.signal.addEventListener('abort', () => { stopped++; reject(new DOMException('stopped', 'AbortError')); }); });
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await until(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id }); shell.activate('bearbeta');
      /** @type {HTMLElement} */ (await until(() => root.querySelector('[data-model-loading-stop] button'), 30000, 'Avbryt')).click();
      const again = /** @type {HTMLElement} */ (await until(() => root.querySelector('[data-model-stopped] [data-model-again] button'), 5000, 'that it was stopped'));
      assert.equal(stopped, 1, 'the engine was told'); const box = /** @type {HTMLElement} */ (root.querySelector('[data-model-stopped]'));
      assert.ok(parseFloat(getComputedStyle(box).paddingLeft) > 0 && box.querySelector('[data-model-part-open]'), 'with room round it, and the way to a part of the model (G541)');
      assert.ok(!root.querySelector('.dm-model-loading') && !/model\.loading/.test(root.textContent));
      engine.meshes = real; again.click();
      await until(() => root.querySelector('[data-model-frame] .dm-model-host canvas'), 30000, 'the model drawn');
      assert.ok(!root.querySelector('[data-model-stopped]'));
    } finally {
      engine.meshes = real; root.remove(); D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 90000);

  test('ifc engines: a model the engine cannot draw is told in the app\'s words with the other engine a press away, and nothing changes by itself (P-3280)', async (assert) => {
    const datasets = D.require('data/datasets'); const draw = D.require('viz/model-draw'); const { t } = D.require('ui/i18n'); const made = []; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    const until = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); } };
    const real = engine.meshes; const warn = console.warn; const own = await engine.engine(); const other = own === 'ifclite' ? 'web-ifc' : 'ifclite'; const setting = await idb.getSetting('ifc.engine', null); const asked = /** @type {any[]} */ ([]); const written = /** @type {string[]} */ ([]);
    const box = () => /** @type {any} */ (root.querySelector('[data-model-failed]')); const press = (/** @type {string} */ sel) => box().querySelector(sel + ' button').click(); const gone = async () => { await until(() => !box(), 5000, 'the drawing to begin again'); };
    try {
      const ds = await D.require('io/import').run(new File([fixtures.ifcText({ walls: 2, name: 'svar.ifc' })], 'svar.ifc'), { format: 'model' }, null, 'Svårt hus'); made.push(ds.id);
      console.warn = (...x) => { written.push(x.map(String).join(' ')); };
      let said = 'RuntimeError: unreachable'; engine.meshes = async (_bytes, o) => { asked.push(o.engine); throw new Error(said); };
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root);
      await until(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset'); shell.store.set({ selectedId: ds.id }); shell.activate('bearbeta');
      await until(box, 30000, 'what is said'); const words = box().textContent;
      assert.ok(words.includes(t('model.err.draw', { engine: draw.nameOf(own) })) && words.includes(t('model.err.draw.other', { engine: draw.nameOf(other) })) && !/unreachable|RuntimeError/.test(root.textContent), words);
      assert.ok(written.some((x) => x.includes('unreachable')), 'what the engine said is in the console'); assert.ok(asked.length && asked.every((x) => x === undefined), 'the app has not changed engine by itself'); assert.ok(box().querySelector('[data-model-part-open]'));
      // Out of memory: said with the size, and the other engine is promised nothing.
      said = 'out of memory'; press('[data-model-again]'); await gone(); await until(box, 30000, 'that the memory is out');
      assert.ok(box().textContent.includes(t('model.err.memory', { size: D.require('ui/i18n').formatBytes(new TextEncoder().encode(fixtures.ifcText({ walls: 2, name: 'svar.ifc' })).length) })) && box().textContent.includes(t('model.err.draw.other.full', { engine: draw.nameOf(other) })) && !/out of memory/.test(root.textContent), box().textContent);
      // The other one fails too: neither is offered again, but the person may try once more.
      asked.length = 0; press('[data-model-other-engine]'); await gone(); await until(box, 30000, 'that the other failed too'); assert.ok(asked.length && asked.every((x) => x === other), 'the other engine: ' + asked);
      assert.ok(!box().querySelector('[data-model-other-engine]') && box().querySelector('[data-model-again]'), 'no engine that has failed is offered');
      engine.meshes = (bytes, o) => { asked.push(o.engine); return real(bytes, o); }; press('[data-model-again]');
      await until(() => root.querySelector('[data-model-frame] .dm-model-host canvas'), 30000, 'the model drawn'); assert.equal(asked[asked.length - 1], other); assert.ok(!box()); assert.equal(await idb.getSetting('ifc.engine', null), setting, 'the app\'s own choice stands');
      // web-ifc turns bodies along an alignment the wrong way: it is not offered for such a file.
      const file = new File([fixtures.ifcText({ walls: 1 }).replace(/ENDSEC;(\s*END-ISO)/, '#99999=IFCSECTIONEDSOLIDHORIZONTAL($,(),());\nENDSEC;$1')], 'linje.ifc'); const line = await D.require('io/import').run(file, { format: 'model' }, null, 'Linjen'); made.push(line.id);
      engine.meshes = async () => { throw new Error('unreachable'); }; const err = await draw.meshesOf(line.id).then(() => null, (e) => e); assert.deepEqual([err.engine, err.other], ['ifclite', null]);
      if (shell.destroy) shell.destroy();
    } finally {
      engine.meshes = real; console.warn = warn; root.remove(); for (const id of made) { draw.setGeometry(id, 'engine'); await datasets.remove(id).catch(() => {}); } draw.clearCache();
    }
    return 'ok';
  }, 120000);

  test('ifc engines: every check, measure and export that reads shapes says what went wrong in the 3D view\'s words (P-3284)', async (assert) => {
    const { t, formatBytes } = D.require('ui/i18n'); const real = /** @type {any} */ ({}); const warn = console.warn; const made = []; const own = await engine.engine(); const name = own === 'ifclite' ? 'IFClite' : own;
    const NAMES = ['meshes', 'spaces', 'bodies', 'shapes', 'measures', 'clash', 'remedy', 'duplicates']; const bytes = encode(fixtures.ifcText({ walls: 2 })); let raw = 'RuntimeError: unreachable';
    const words = async (/** @type {() => any} */ work) => { try { await work(); } catch (err) { return String((err && err.message) || err); } return 'nothing was said'; };
    try {
      const ds = await D.require('io/import').run(new File([bytes], 'krock.ifc'), { format: 'model' }, null, 'Krockhuset'); made.push(ds.id); console.warn = () => {};
      for (const k of NAMES) { real[k] = engine[k]; engine[k] = async () => { throw new Error(raw); }; }
      // As they are met: the clash check, the comparison of the engines' own words, and the measures.
      const side = { datasetId: ds.id }; const clash = () => D.require('analysis/clash').run({ a: side, b: side, mode: 'intersection', tolerance: 0.002 });
      assert.equal(await words(clash), t('model.err.draw', { engine: name }), 'the clash check');
      raw = 'out of memory'; assert.equal(await words(clash), t('model.err.memory', { size: formatBytes(bytes.length) }), 'and with the memory out');
      // And every call there is, whoever makes it.
      const said = D.require('engines/ifc-said'); const one = [{ bytes }]; raw = 'RuntimeError: unreachable';
      const calls = { meshes: [bytes, { engine: 'web-ifc' }], spaces: [bytes], bodies: [bytes, ['IFCWALL']], shapes: [bytes, bytes, []], measures: [bytes, bytes, [], []], clash: [one, {}], remedy: [one, {}, {}], duplicates: [one, {}] };
      assert.deepEqual(Object.keys(calls), NAMES); for (const k of NAMES) assert.equal(await words(() => said[k](...calls[k])), t('model.err.draw', { engine: k === 'meshes' ? 'web-ifc' : name }), k);
      const stop = new DOMException('stopped', 'AbortError'); engine.bodies = async () => { throw stop; }; assert.equal(await said.bodies(bytes, []).catch((/** @type {any} */ e) => e), stop, 'a stop is a stop');
    } finally { console.warn = warn; for (const k of Object.keys(real)) engine[k] = real[k]; for (const id of made) await D.require('data/datasets').remove(id); }
    return 'ok';
  }, 60000);

  test('ifc engines: web-ifc and IFClite agree on elements, boxes, areas, volumes, rooms and clashes', async (assert) => {
    const notes = [];
    // The wall type with a RepresentationMap (the first wall's body): IFClite meshes it, but a type is no element of the model.
    const typed = fixtures.ifcText().replace('#1038=IFCWALLTYPE(', '#9100=IFCREPRESENTATIONMAP(#1013,#1058);\n#1038=IFCWALLTYPE(')
      .replace(/(#1038=IFCWALLTYPE\('[^']*',#1004,'[^']*',\$,\$,\(#1037\),)\$/, '$1(#9100)');
    assert.ok(typed.includes('(#1037),(#9100)'), 'the type has its map');
    // STEP allows blanks between tokens: one wall written as some exporters write it.
    const spaced = fixtures.ifcText().replace(/#1060=IFCWALL\(([^\n]*)\);/, (_m, args) => '#1060 = IFCWALL (' + args.split(',').join(', ') + ');');
    assert.ok(spaced.includes('#1060 = IFCWALL ('), 'the wall is spaced');
    for (const [name, text] of [['plain', fixtures.ifcText()], ['rooms', fixtures.ifcText({ spaces: true, far: true })], ['far', farText()], ['type with a map', typed], ['spaced', spaced]]) {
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
  /** The fixture with a round column (#9009, 3 m across and high), whose triangles depend on IFClite's detail. */
  function columnText(x = 10000) {
    const text = fixtures.ifcText();
    const ctx = /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/.exec(text)[1];
    const add = [`#9001=IFCCARTESIANPOINT((${x}.,0.,0.));`, '#9002=IFCAXIS2PLACEMENT3D(#9001,$,$);', '#9003=IFCLOCALPLACEMENT($,#9002);',
      '#9010=IFCCARTESIANPOINT((0.,0.));', '#9011=IFCAXIS2PLACEMENT2D(#9010,$);', '#9004=IFCCIRCLEPROFILEDEF(.AREA.,$,#9011,1500.);',
      '#9005=IFCDIRECTION((0.,0.,1.));', '#9012=IFCCARTESIANPOINT((0.,0.,0.));', '#9013=IFCAXIS2PLACEMENT3D(#9012,$,$);',
      '#9006=IFCEXTRUDEDAREASOLID(#9004,#9013,#9005,3000.);', `#9007=IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#9006));`,
      '#9008=IFCPRODUCTDEFINITIONSHAPE($,$,(#9007));', "#9009=IFCCOLUMN('3Column000000000000001',$,'Pelare',$,$,#9003,#9008,$,$);"];
    const end = text.lastIndexOf('ENDSEC;');
    return text.slice(0, end) + add.join('\n') + '\n' + text.slice(end);
  }
  test('ifc engines: an element\'s volume is the same near the origin and 2 km from the rest of the model', async (assert) => {
    const notes = [];
    for (const name of engine.ENGINES) {
      const near = await engine.meshes(encode(columnText()), { engine: name });
      const far = await engine.meshes(encode(columnText(2000000)), { engine: name });
      engine.release();
      const vol = (m) => m.stats.find((r) => r[0] === 9009)[2];
      const a = vol(near); const b = vol(far);
      assert.ok(Math.abs(a - Math.PI * 1.5 * 1.5 * 3) < 0.08 * Math.PI * 1.5 * 1.5 * 3, `${name}: the column holds about (a few sides short of a circle) π·1.5²·3 m³: ${a}`);
      assert.ok(Math.abs(a - b) < 1e-3 * a, `${name}: and as much 2 km away: ${a} / ${b}`);
      notes.push(`${name} ${a.toFixed(3)}/${b.toFixed(3)} m³`);
    }
    return notes.join(', ');
  }, 120000);
  /** Triangles of an element in meshes' result. */
  function trianglesOf(m, id) {
    let n = 0;
    for (let i = 0; i < m.ranges.length; i += 4) if (m.ranges[i] === id) n += m.ranges[i + 3] / 3;
    return n;
  }

  test('ifc engines: IFClite in several workers gives what one gives, its file read through once (PLAN 14 d)', async (assert) => {
    assert.equal(engine.poolSize(10 * 1024 * 1024), 1, 'a small file is meshed in one worker');
    const big = engine.poolSize(200 * 1024 * 1024);
    assert.ok(big >= 1 && big <= 4, 'a large one in one to four: ' + big);
    // Where the browser does not say how much memory there is, a phone or a tablet gets a smaller share than a computer (P-586).
    const MB = 1024 * 1024; const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Safari/605.1.15';
    const pool = (nav) => engine.poolSize(100 * MB, Object.assign({ hardwareConcurrency: 8 }, nav));
    assert.equal(pool({ userAgent: MAC, maxTouchPoints: 0 }), 4, 'a Mac as before');
    assert.equal(pool({ userAgent: MAC, maxTouchPoints: 5 }), 1, 'an iPad, which says it is a Mac');
    assert.equal(pool({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)', maxTouchPoints: 5 }), 1, 'an iPhone');
    assert.equal(pool({ userAgent: 'Mozilla/5.0 (Android 16; Mobile; rv:160.0) Gecko/160.0 Firefox/160.0' }), 1, 'Firefox on Android');
    assert.equal(pool({ userAgent: 'Mozilla/5.0 (Linux; Android 10; K) Chrome/158.0.0.0 Mobile', deviceMemory: 8 }), 4, 'a phone that says how much it has');
    // The work left, by the pace of a few jobs, decides how many share it (P-836).
    assert.deepEqual([0, 280, 640, 1400, 60000].map((ms) => engine.workersFor(ms, 4)), [1, 1, 2, 4, 4]); assert.equal(engine.workersFor(60000, 1), 1);
    const rows = encode(fixtures.ifcText({ walls: 200 })); const alone = await engine.meshes(rows, { engine: 'ifclite', workers: 1 }); const tried = await engine.meshes(rows, { engine: 'ifclite', most: 3 });
    assert.ok(tried.workers >= 1 && tried.workers <= 3 && tried.elements === alone.elements && tried.failed.length === alone.failed.length, `tried first: ${tried.workers} workers, ${tried.elements} of ${alone.elements}`);
    assert.deepEqual(tried.stats.map((x) => [x[0], trianglesOf(tried, x[0])]).sort((x, y) => x[0] - y[0]), alone.stats.map((x) => [x[0], trianglesOf(alone, x[0])]).sort((x, y) => x[0] - y[0]), 'every element once, as in one worker');
    const notes = [];
    for (const [name, text] of [['plain', fixtures.ifcText()], ['far', farText()], ['column', columnText()]]) {
      const one = await engine.meshes(encode(text), { engine: 'ifclite' });
      for (const n of [2, 3]) {
        const many = await engine.meshes(encode(text), { engine: 'ifclite', workers: n });
        assert.equal(many.workers, n, `${name}: ${n} workers`);
        assert.equal(many.elements, one.elements, `${name}: the same number of elements`);
        assert.deepEqual(many.coordination, one.coordination, `${name}: the same move`);
        const so = new Map(one.stats.map((s) => [s[0], s]));
        assert.equal(many.stats.length, one.stats.length);
        for (const s of many.stats) {
          const o = so.get(s[0]);
          assert.ok(o && Math.abs(o[1] - s[1]) < 1e-9 && Math.abs(o[2] - s[2]) < 1e-9 && [0, 1, 2].every((k) => o[3][k] === s[3][k] && o[4][k] === s[4][k]), `${name}: #${s[0]} measures the same`);
          assert.equal(trianglesOf(many, s[0]), trianglesOf(one, s[0]), `${name}: #${s[0]} has as many triangles`);
        }
        // The element numbers the culling reads run 0 … n-1 and every vertex carries its element's, and its id.
        assert.deepEqual(many.stats.map((s) => s[6]).sort((x, y) => x - y), many.stats.map((_s, i) => i), `${name}: the element numbers`);
        const nOf = new Map(many.stats.map((s) => [s[0], s[6]]));
        for (let i = 0; i < many.ranges.length; i += 4) {
          const [id, bi, first, count] = [many.ranges[i], many.ranges[i + 1], many.ranges[i + 2], many.ranges[i + 3]];
          const b = many.batches[bi];
          for (let t = first; t < first + count; t++) {
            const v = b.index[t];
            const vid = (b.ids[v * 3] << 16) | (b.ids[v * 3 + 1] << 8) | b.ids[v * 3 + 2];
            if (vid !== id || b.elems[v] !== nOf.get(id)) { assert.ok(false, `${name}: vertex ${v} of #${id} carries #${vid}, number ${b.elems[v]}`); break; }
          }
        }
        const colours = many.batches.map((b) => b.color.map((c) => Math.round(c * 255)).join(','));
        assert.equal(new Set(colours).size, colours.length, `${name}: one batch per colour`);
      }
      notes.push(name);
    }
    engine.release();
    return 'ok: ' + notes.join(', ');
  }, 180000);

  /** The engine from the start, with every message to its workers seen by `on` before it goes; true from it keeps the message back. @param {(w: any, message: any, first: boolean) => any} on @param {(made: any[]) => Promise<any>} work */
  async function watched(on, work) {
    const real = D.workers.create; /** @type {any[]} */ const made = []; engine.terminate();
    D.workers.create = (/** @type {any} */ o) => { const w = real(o); const post = w.postMessage.bind(w); made.push(w); w.postMessage = (/** @type {any} */ m, /** @type {any} */ t) => { if (!on(w, m, w === made[0])) post(m, t); }; return w; };
    try { return await work(made); } finally { D.workers.create = real; engine.terminate(); }
  }
  const same = (/** @type {any} */ m) => m.stats.map((/** @type {any} */ x) => [x[0], trianglesOf(m, x[0])]).sort((/** @type {number[]} */ x, /** @type {number[]} */ y) => x[0] - y[0]);
  const lite = (/** @type {Uint8Array} */ bytes, more = {}) => engine.meshes(bytes, Object.assign({ engine: 'ifclite', workers: 3 }, more));

  test('ifc engines: a worker that dies says why, lets go of the file in the first, and the next meshing is whole (P-3274)', async (assert) => {
    const bytes = encode(fixtures.ifcText({ walls: 60 })); const whole = same(await lite(bytes)); const size = bytes.length;
    for (const [type, helper] of /** @type {Array<[string, boolean]>} */ ([['lite', true], ['litePart', true], ['litePart', false], ['liteMissed', false], ['merge', false]])) {
      let dead = false; /** @type {string[]} */ const asked = [];
      await watched((w, m, first) => {
        if (first) asked.push(m.type); if (dead || m.type !== type || first === helper) return false;
        dead = true; w.terminate(); setTimeout(() => w.dispatchEvent(Object.assign(new Event('error'), { message: 'out of memory' })), 0); return true;
      }, async () => {
        const said = await lite(bytes).then(() => '', (/** @type {any} */ err) => String(err.message)); assert.ok(/out of memory/.test(said), `${helper ? 'a helper' : 'the first'} at ${type}: ${said}`);
        assert.equal(asked.includes('liteDrop'), helper, 'the first is told that its file is done with, while it lives'); assert.equal(bytes.length, size, 'the page\'s own file is untouched');
        assert.deepEqual(same(await lite(bytes)), whole, 'and the next is whole');
      });
    }
    return 'ok';
  }, 120000);

  test('ifc engines: a meshing stopped at any of its steps ends as stopped, and the next is whole (P-3274)', async (assert) => {
    const bytes = encode(fixtures.ifcText({ walls: 60 })); const whole = same(await lite(bytes));
    for (const type of ['litePrepass', 'litePart', 'liteMissed', 'merge']) {
      const stop = new AbortController(); let seen = false;
      await watched((_w, m) => { if (m.type === type && !seen) { seen = true; setTimeout(() => stop.abort(), 0); } return false; }, async () => {
        const done = await lite(bytes, { signal: stop.signal }).then((/** @type {any} */ m) => same(m), (/** @type {any} */ err) => err.name);
        assert.ok(seen, type + ' was reached'); if (done !== 'AbortError') assert.deepEqual(done, whole, `${type}: ready before it was stopped, and whole`);
        assert.deepEqual(same(await lite(bytes)), whole, `${type}: the next is whole`);
      });
    }
    // Stopped as the message goes, before any answer can have come.
    for (const type of ['litePrepass', 'litePart', 'liteMissed', 'merge']) {
      const stop = new AbortController();
      await watched((_w, m) => { if (m.type !== type) return false; stop.abort(); return true; }, async () => { assert.equal(await lite(bytes, { signal: stop.signal }).then(() => 'done', (/** @type {any} */ err) => err.name), 'AbortError', type); });
    }
    return 'ok';
  }, 120000);

  test('ifc engines: a file IFClite gives up on ends with its error, and web-ifc still makes it of the same bytes (P-3274)', async (assert) => {
    const bytes = encode(fixtures.ifcText({ walls: 60 })); const elements = (await engine.meshes(bytes, { engine: 'web-ifc' })).elements;
    for (const helper of [true, false]) {
      /** @type {string[]} */ const asked = [];
      // Without the pre-pass, or with no jobs to read, the engine's own code throws in the worker.
      await watched((_w, m, first) => { if (first) asked.push(m.type); if (m.type === 'litePart' && first !== helper) { if (helper) m.pp = {}; else m.jobs = null; } return false; }, async () => {
        const said = await lite(bytes).then(() => '', (/** @type {any} */ err) => String(err.message)); assert.ok(said, 'an error, no meshes with a part missing'); assert.ok(asked.includes('liteDrop'), 'and the first lets go of the file');
        assert.equal((await engine.meshes(bytes, { engine: 'web-ifc' })).elements, elements, 'web-ifc makes it');
      });
    }
    return 'ok';
  }, 120000);

  test('ifc engines: two models at once, as a model and its linked one, each get their own file and helpers (P-3274)', async (assert) => {
    const one = encode(fixtures.ifcText({ walls: 60 })); const two = encode(fixtures.ifcText({ walls: 25 }).replace(/IFCWALL\(/g, 'IFCWALL(   ')); const alone = [same(await lite(one)), same(await lite(two))];
    engine.terminate(); const both = await Promise.all([lite(one), lite(two)]); assert.deepEqual(both.map(same), alone); engine.terminate();
    return 'ok';
  }, 120000);

  test('ifc engines: IFClite divides curved surfaces coarser when chosen, and the 3D view keys its meshes on it', async (assert) => {
    let refused = '';
    try { await engine.setDetail('bogus'); } catch (err) { refused = String(err.message); }
    assert.ok(refused.includes('Unknown detail'), refused);
    const before = await idb.getSetting('ifc.lite.detail', null);
    const counts = {};
    try {
      for (const level of ['low', '']) {
        await engine.setDetail(level);
        assert.equal(await engine.detail(), level);
        if (!/[?&]ifc=web-ifc\b/.test(location.search) && (await engine.engine()) === 'ifclite') assert.equal(await engine.engineKey(), 'ifclite:' + level, 'the key names the detail');
        counts[level || 'normal'] = trianglesOf(await engine.meshes(encode(columnText()), { engine: 'ifclite' }), 9009);
      }
      const many = await engine.meshes(encode(columnText()), { engine: 'ifclite', workers: 2 });
      assert.equal(trianglesOf(many, 9009), counts.normal, 'the helpers divide as the first does');
    } finally {
      engine.release();
      if (before === null) await idb.deleteSetting('ifc.lite.detail'); else await idb.setSetting('ifc.lite.detail', before);
    }
    assert.ok(counts.low > 0 && counts.low < counts.normal, 'coarser, then normal: ' + JSON.stringify(counts));
    return JSON.stringify(counts);
  }, 180000);

  /**
   * A wall of three layers whose materials have colours of their own, without a usage, so that no engine cuts it. @param {number[]} clear how
   * see-through each layer is @returns {string}
   */
  function layeredText(clear) {
    const at = (i) => 40 + i * 10;
    return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('t.ifc','2026-12-23T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
      "#1=IFCPROJECT('0Layers000000000000001',$,'P',$,$,$,$,(#10),#5);", '#2=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#5=IFCUNITASSIGNMENT((#2));', '#6=IFCCARTESIANPOINT((0.,0.,0.));', '#9=IFCAXIS2PLACEMENT3D(#6,$,$);',
      "#10=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#9,$);", "#11=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#10,$,.MODEL_VIEW.,$);",
      "#12=IFCWALL('0Layers000000000000012',$,'W',$,$,#17,#28,$,$);", '#17=IFCLOCALPLACEMENT($,#9);', '#20=IFCDIRECTION((0.,0.,1.));', '#21=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,4.,0.3);', '#26=IFCEXTRUDEDAREASOLID(#21,#9,#20,3.);',
      "#27=IFCSHAPEREPRESENTATION(#11,'Body','SweptSolid',(#26));", '#28=IFCPRODUCTDEFINITIONSHAPE($,$,(#27));',
      ...clear.flatMap((x, i) => [`#${at(i)}=IFCMATERIAL('M${i}',$,$);`, `#${at(i) + 1}=IFCCOLOURRGB($,0.${2 + i * 2},0.1,0.1);`, `#${at(i) + 2}=IFCSURFACESTYLESHADING(#${at(i) + 1},${x.toFixed(1)});`, `#${at(i) + 3}=IFCSURFACESTYLE('S${i}',.BOTH.,(#${at(i) + 2}));`,
        `#${at(i) + 4}=IFCSTYLEDITEM($,(#${at(i) + 3}),$);`, `#${at(i) + 5}=IFCSTYLEDREPRESENTATION(#11,'Body',$,(#${at(i) + 4}));`, `#${at(i) + 6}=IFCMATERIALDEFINITIONREPRESENTATION($,$,(#${at(i) + 5}),#${at(i)});`, `#${at(i) + 7}=IFCMATERIALLAYER(#${at(i)},0.1,$,$,$,$,$);`]),
      "#90=IFCMATERIALLAYERSET((#47,#57,#67),'L',$);", "#91=IFCRELASSOCIATESMATERIAL('0Layers000000000000091',$,$,$,(#12),#90);", 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
  }
  /** The wall with a usage of its layers, which IFClite cuts, and with a green of its own when `own`. @param {boolean} own */
  const cutText = (own) => layeredText([0, 0, 0.8]).replace('(#12),#90);', '(#12),#92);\n#92=IFCMATERIALLAYERSETUSAGE(#90,.AXIS2.,.POSITIVE.,-0.15,$);' +
    (own ? "\n#93=IFCCOLOURRGB($,0.,1.,0.);\n#94=IFCSURFACESTYLESHADING(#93,0.);\n#95=IFCSURFACESTYLE('Egen',.BOTH.,(#94));\n#96=IFCSTYLEDITEM(#26,(#95),$);" : ''));
  /** The colours a wall is drawn in, rounded: red and opacity. @param {any} out @returns {string} */
  const coloursOf = (out) => { const said = []; for (let i = 0; i < out.ranges.length; i += 4) if (out.ranges[i] === 12) { const c = out.batches[out.ranges[i + 1]].color; said.push(c[0].toFixed(1) + '/' + c[3].toFixed(1)); } return said.join(' '); };
  /** What each wall is to look like: solid when a layer is, in the first solid one's colour, and see-through when all are. */
  const LOOKS = [[[0, 0, 0.8], '0.2/1.0'], [[0.8, 0, 0], '0.4/1.0'], [[0.8, 0.8, 0.8], '0.2/0.2']];

  test('ifc engines: a wall with a see-through layer is solid, one of see-through layers alone is not (G347)', async (assert) => {
    try { for (const [clear, want] of /** @type {any[]} */ (LOOKS)) assert.equal(coloursOf(await engine.meshes(encode(layeredText(clear)), { engine: 'ifclite' })), want, String(clear)); } finally { engine.release(); }
    return 'ok';
  }, 60000);

  test('ifc engines: a wall cut into its layers has their colours, and its own when it has one (P-1933)', async (assert) => {
    try {
      const plain = coloursOf(await engine.meshes(encode(cutText(false)), { engine: 'ifclite' })).split(' ');
      assert.deepEqual(plain.sort(), ['0.2/1.0', '0.4/1.0', '0.6/0.2'], 'a band per layer');
      const own = new Set(coloursOf(await engine.meshes(encode(cutText(true)), { engine: 'ifclite' })).split(' '));
      assert.deepEqual([...own], ['0.0/1.0'], 'the style of the body goes before the layers');
    } finally { engine.release(); }
    return 'ok';
  }, 60000);

  test('ifc engines: IfcOpenShell gives the wall of layers the same look (with Python)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { bridge } = D.require('data/python-bridge');
    const drawn = async (/** @type {number[]} */ clear) => { const out = await bridge.runIfcMeshes(encode(layeredText(clear))); return { look: coloursOf(await engine.packed(out.bin)), info: JSON.stringify(out.info) }; };
    // Safari once drew nothing for the first wall (P-2927): the wall drawn once more tells whether it stays.
    try { for (const [clear, want] of /** @type {any[]} */ (LOOKS)) { const one = await drawn(clear); assert.equal(one.look, want, one.look === want ? '' : `${clear}, told ${one.info}, and drawn once more ${JSON.stringify(await drawn(clear))}`); } } finally { engine.release(); }
    return 'ok';
  }, 900000);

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
    assert.deepEqual(sel.options.map((o) => o.value), ['ifclite', 'web-ifc'], 'IFClite, the default, first');
    assert.equal(sel.value, (await idb.getSetting('ifc.engine', null)) || 'ifclite', 'it shows the saved engine');
    assert.equal(!!el.querySelector('[data-ifc-detail]'), sel.value === 'ifclite', 'the detail of curved surfaces is offered with IFClite only');
    const before = await idb.getSetting('ifc.engine', null);
    try {
      await idb.setSetting('ifc.engine', 'ifclite');
      const lite = await settings.componentsCard({ ui: { icon: D.require('ui/icons').icon, button: D.require('ui/basic').button, toast: { show() {} } }, shell: { log() {} } }, () => {});
      const detailSel = lite.querySelector('details.dm-more [data-ifc-detail]');
      assert.ok(detailSel, 'with IFClite chosen the detail is beside the engine');
      assert.deepEqual(detailSel.options.map((o) => o.value), ['', 'low']);
    } finally {
      if (before === null) await idb.deleteSetting('ifc.engine'); else await idb.setSetting('ifc.engine', before);
    }
    return 'ok';
  });
})();
