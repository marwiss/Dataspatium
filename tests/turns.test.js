// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Heavy work off the page (P-440): turns, large answers from SQLite in parts, workbooks in a worker and large ZIP files. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  test('turns: the page gets its turn during long work, and the texts are the same', async (assert) => {
    const turns = D.require('platform/turns');
    let seen = 0; let on = true;
    const tick = () => { seen++; if (on) setTimeout(tick, 0); };
    setTimeout(tick, 0);
    const pace = turns.pace(5); const until = performance.now() + 120; let rests = 0;
    while (performance.now() < until) if (pace.due()) { await pace.rest(); rests++; }
    on = false;
    assert.ok(rests > 3 && seen > 1, `rests ${rests}, others' turns ${seen}`);
    const rows = Array.from({ length: 5001 }, (_, i) => i);
    const parts = await turns.texts(rows, (r, n) => { assert.equal(r, n); return r + ';'; });
    assert.ok(parts.length > 2 && parts.join('') === rows.map((r) => r + ';').join(''), 'every row once, in order');
    assert.deepEqual(await turns.texts([], () => 'x'), []);
    const words = ['å'.repeat(399999) + '\u{1F3E0}', 'x', '', 'slut'.repeat(300000)]; const same = new TextEncoder().encode(words.join('')); const got = await turns.bytes(words); assert.equal(got.length, same.length); assert.ok(got.every((v, i) => v === same[i]), 'the same bytes, and no letter parted');
    return rests + ' rests';
  });

  test('turns: a large answer from SQLite comes whole, also when others are asked at the same time', async (assert) => {
    const { SqliteEngine } = D.require('engines/sqlite');
    const engine = new SqliteEngine();
    await engine.start();
    try {
      await engine.open();
      const many = "with recursive n(i) as (select 1 union all select i + 1 from n where i < 40000) select i, 'rad ' || i as text, i * 0.5 as tal from n";
      const [large, small, both] = await Promise.all([engine.exec(many), engine.exec('select 1 as a'), engine.exec(`select 2 as b; ${many}; select 3 as c`)]);
      assert.equal(large[0].values.length, 40000);
      assert.ok(large[0].values.every((r, i) => r[0] === i + 1 && r[1] === 'rad ' + (i + 1) && r[2] === (i + 1) / 2), 'in order');
      assert.deepEqual(small, [{ columns: ['a'], values: [[1]] }]);
      assert.deepEqual(both.map((s) => [s.columns, s.values.length]), [[['b'], 1], [['i', 'text', 'tal'], 40000], [['c'], 1]]);
      let said = '';
      try { await engine.exec('select a from nowhere'); } catch (err) { said = String(/** @type {any} */ (err).message); }
      assert.ok(/nowhere/.test(said), said);
    } finally { engine.terminate(); }
    return 'ok';
  });

  test('turns: a large answer from a worker is put back whole, and a core gets its items in pieces', async (assert) => {
    const parts = D.require('platform/worker-parts');
    const nodes = Object.fromEntries(Array.from({ length: 6000 }, (_, i) => [i * 3 + 1, { c: 'IfcWall', n: 'V' + i }]));
    const kept = { schema: 'IFC4', nodes, storeys: [{ id: 1, axes: Array.from({ length: 5200 }, (_, i) => [i, i]), few: [1, 2] }, { id: 2, axes: [], box: new Float32Array([1, 2]) }], none: null };
    const was = JSON.stringify(kept);
    const got = await new Promise((resolve, reject) => {
      const waiting = {}; let pieces = 0;
      const worker = D.workers.create({ namespace: 'parts-test', name: 'parts-test', net: 'none', source: parts.source + 'self.onmessage = function (ev) { self.postMessage({ ok: true, result: dataspatiumInParts(1, ev.data, function (m) { self.postMessage(m); }) }); };' });
      worker.onerror = (ev) => reject(new Error(String(ev.message)));
      worker.onmessage = (ev) => { const m = ev.data || {}; if (m.add) { pieces++; parts.take(waiting, m); return; } if (!m.ok) return; worker.terminate(); resolve({ pieces, result: parts.whole(waiting, m.result) }); };
      worker.postMessage(kept);
    });
    assert.equal(got.pieces, 23, '12 and 11 pieces of at most 500');
    assert.equal(JSON.stringify(got.result), was, 'the same');
    const items = Array.from({ length: 1201 }, (_, i) => ({ id: i, pos: new Float64Array([i, 1]) }));
    function sumCore(input) { return { n: input.items.length, sum: input.items.reduce(function (s, x) { return s + x.pos[0] * input.by; }, 0), extra: input.extra.byteLength }; }
    const extra = new ArrayBuffer(8);
    const out = await parts.compute('sum-core', sumCore.toString(), 'sumCore', { items, by: 2, extra }, items.slice(1).map((x) => /** @type {ArrayBuffer} */ (x.pos.buffer)).concat(extra));
    assert.deepEqual(out, { n: 1201, sum: 1200 * 1201, extra: 8 });
    assert.ok(items[1].pos.length === 0 && items[0].pos.length === 2 && extra.byteLength === 0, 'only what was given over is gone');
    let said = '';
    try { await parts.compute('sum-core', 'function bad() { throw new Error("no"); }', 'bad', {}); } catch (err) { said = String(/** @type {any} */ (err).message); }
    assert.equal(said, 'no');
    return 'ok';
  });

  test('turns: a workbook written in a worker keeps text, numbers, dates and its sheets', async (assert) => {
    const day = new Date(2026, 11, 23);
    const rows = [['namn', 'tal', 'dag']].concat(/** @type {any} */ (Array.from({ length: 12000 }, (_, i) => ['Å ' + i, i / 4, day])));
    for (const type of /** @type {Array<'xlsx'|'ods'>} */ (['xlsx', 'ods'])) {
      const blob = await D.require('io/spreadsheet-writer').write([{ name: 'Data', rows, cellOf: (v, c) => (c === 1 ? v * 2 : v) }, { name: 'Om', rows: [['rad', 'tom', 'sist'], ['ett', null, 0], [null, undefined, ''], ['två', undefined, 3]] }], type);
      const XLSX = /** @type {any} */ (globalThis).XLSX;
      const book = XLSX.read(await blob.arrayBuffer(), { type: 'array', cellDates: true });
      assert.deepEqual(book.SheetNames, ['Data', 'Om'], type);
      const back = XLSX.utils.sheet_to_json(book.Sheets.Data, { header: 1 });
      // A sheet without cellOf, with empty cells: they stay empty and nothing else moves.
      assert.deepEqual(XLSX.utils.sheet_to_json(book.Sheets.Om, { header: 1, defval: null }).map((r) => [r[0], r[1], r[2] === '' ? null : r[2]]), [['rad', 'tom', 'sist'], ['ett', null, 0], [null, null, null], ['två', null, 3]], type);
      assert.equal(back.length, 12001, type);
      assert.deepEqual(back[0], ['namn', 'tal', 'dag'], 'the head as it is');
      assert.deepEqual(back[12000].slice(0, 2), ['Å 11999', 11999 / 2], type);
      assert.ok(back[12000][2] instanceof Date && Math.abs(back[12000][2] - day.getTime()) < 86400000, 'a date: ' + back[12000][2]);
    }
    return 'ok';
  }, 60000);

  test('turns: a large ZIP is packed outside the page and reads back the same', async (assert) => {
    const zip = D.require('platform/storage/zip');
    const text = Array.from({ length: 120000 }, (_, i) => 'rad ' + i).join('\n'); const noise = new Uint8Array(400000);
    for (let i = 0; i < noise.length; i += 65536) crypto.getRandomValues(noise.subarray(i, Math.min(noise.length, i + 65536)));
    const files = { 'mapp/lång text.txt': text, 'brus.bin': noise, 'tom.txt': '', 'kort.txt': 'hej' };
    for (const level of [6, 0]) {
      const blob = await zip.createZip(files, { level });
      assert.ok(level ? blob.size < 1000000 : blob.size > text.length + noise.length, `level ${level}: ${blob.size}`);
      // fflate checks nothing of the sizes it does not need: its list says what the headers say.
      const list = await zip.listZip(blob);
      assert.deepEqual(list.map((e) => [e.name, e.size]), [['mapp/lång text.txt', text.length], ['brus.bin', noise.length], ['tom.txt', 0], ['kort.txt', 3]]);
      const back = await zip.readZip(blob);
      assert.equal(zip.text(back['mapp/lång text.txt']), text);
      assert.ok(back['brus.bin'].every((v, i) => v === noise[i]) && back['tom.txt'].length === 0 && zip.text(back['kort.txt']) === 'hej', 'the others');
    }
    return 'ok';
  }, 60000);

  test('turns: a table as JSON and CSV is written as before', async (assert) => {
    const datasets = D.require('data/datasets');
    const meta = await datasets.create({ name: 'Turer', columns: [{ name: 'a', type: 'text' }, { name: 'b', type: 'boolean' }, { name: 'c', type: 'number' }], rows: [['rad\nett', 1, 1.5], ['=2', 0, null], [null, null, -3]] });
    try {
      const { exportDataset } = D.require('io/export');
      const json = await (await exportDataset(meta.id, 'json')).blob.text();
      assert.equal(json, JSON.stringify([{ a: 'rad\nett', b: true, c: 1.5 }, { a: '=2', b: false, c: null }, { a: null, b: null, c: -3 }], null, 2));
      assert.equal(await (await exportDataset(meta.id, 'csv', { decimal: 'comma' })).blob.text(), 'a;b;c\r\n"rad\nett";true;1,5\r\n\'=2;false;\r\n;;-3\r\n');
    } finally { await datasets.remove(meta.id); }
    return 'ok';
  });

  test('turns: a file is copied in turns, with a buffer of its own, and the engine keeps and gives back its bytes (P-1886)', async (assert) => {
    const turns = D.require('platform/turns'); const datasets = D.require('data/datasets'); const files = D.require('data/dataset-files');
    const big = new Uint8Array(9 * 1024 * 1024 + 7); for (let i = 0; i < big.length; i += 997) big[i] = i % 251; big[big.length - 1] = 9;
    const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    const copy = await turns.copy(big); assert.ok(copy.buffer !== big.buffer && same(copy, big), 'the same bytes, another buffer');
    const part = await turns.copy(big.subarray(5, 25)); assert.deepEqual([part.length, part.buffer.byteLength], [20, 20], 'a part has a buffer of its own size');
    assert.equal((await turns.copy(new ArrayBuffer(3))).length, 3); assert.equal((await turns.copy(new Uint8Array(0))).length, 0);
    const handle = await datasets.createEmpty({ name: 'Stor fil', columns: [{ name: 'a', type: 'text' }], kind: 'document' });
    try {
      await files.put(handle, [{ name: 'stor.bin', bytes: big }, { name: 'liten.bin', bytes: big.subarray(0, 100) }, { name: 'blob.bin', bytes: /** @type {any} */ (new Blob([big.subarray(0, 50)])) }]);
      assert.equal(big.length, 9 * 1024 * 1024 + 7, 'the bytes given are still the caller\'s');
      const got = (await handle.engine.exec('select name, size, bytes from _files order by name'))[0].values;
      assert.deepEqual(got.map((x) => [x[0], x[1], x[2].length]), [['blob.bin', 50, 50], ['liten.bin', 100, 100], ['stor.bin', big.length, big.length]]); assert.ok(same(got[2][2], big), 'as they were');
      assert.ok(same((await handle.engine.exec("select bytes from _files where name = 'stor.bin'"))[0].values[0][0], big), 'and again');
    } finally { datasets.abortImport(handle); }
    return 'ok';
  }, 60000);

  test('turns: a large model\'s corners reach the graphics card in pieces, and its picture is the same (P-1906)', async (assert) => {
    const { draw, up } = await D.ensure(['draw'], () => ({ draw: D.require('viz/model-draw'), up: D.require('viz/model-upload') })); const THREE = await draw.ensureThree();
    const canvas = document.createElement('canvas'); let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false }); } catch (_err) { return 'skipped: no WebGL'; }
    const side = 48; const N = 60;
    // N × N squares in a chequered pattern of heights, so that a piece in the wrong place shows.
    const made = () => {
      const pos = []; const nor = []; const index = [];
      for (let i = 0; i < N * N; i++) {
        const x = (i % N) / N * 2 - 1; const y = Math.floor(i / N) / N * 2 - 1; const w = i % 7 ? 2 / N : 0.6 / N; const tilt = (i * 37 % 100) / 100;
        for (const [a, b] of [[0, 0], [w, 0], [w, w], [0, w]]) { pos.push(x + a, y + b, 0); nor.push(tilt, 0, Math.sqrt(1 - tilt * tilt)); }
        for (const k of [0, 1, 2, 0, 2, 3]) index.push(i * 4 + k);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1)); return g;
    };
    const gl = renderer.getContext(); const proto = Object.getPrototypeOf(gl); const target = new THREE.WebGLRenderTarget(side, side); const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10); camera.position.z = 5;
    const picture = (g) => {
      const scene = new THREE.Scene(); const material = new THREE.MeshNormalMaterial(); scene.add(new THREE.Mesh(g, material)); renderer.setRenderTarget(target); renderer.render(scene, camera);
      const out = new Uint8Array(side * side * 4); renderer.readRenderTargetPixels(target, 0, 0, side, side, out); renderer.setRenderTarget(null); material.dispose(); return out;
    };
    try {
      const plain = made(); const want = picture(plain); assert.ok(new Set(want).size > 20, 'a picture with something in it');
      const g = made(); const all = g.attributes.position.array.byteLength + g.attributes.normal.array.byteLength + g.index.array.byteLength; const sent = []; const whole = [];
      assert.equal(await up.upload({ THREE, renderer, geometries: [g] }), 0, 'a small model goes with its first picture');
      gl.bufferSubData = (type, at, data, from, count) => { sent.push(count * data.BYTES_PER_ELEMENT); proto.bufferSubData.call(gl, type, at, data, from, count); };
      const pieces = await up.upload({ THREE, renderer, geometries: [g, g], least: 1, piece: 10000 }); delete gl.bufferSubData;
      assert.equal(sent.reduce((a, b) => a + b, 0), all, 'every byte once, also of a geometry named twice'); assert.ok(Math.max(...sent) <= 10000 && pieces === sent.length + 3, `${pieces} pieces, ${sent.length} parts`);
      assert.ok(!Object.prototype.hasOwnProperty.call(gl, 'bufferData'), 'the context is as it was');
      gl.bufferData = (type, data, usage) => { whole.push(data.byteLength || data); proto.bufferData.call(gl, type, data, usage); };
      const got = picture(g); delete gl.bufferData;
      assert.ok(!whole.some((n) => n > 10000), 'nothing of the model is handed over again: ' + whole.join(' ')); assert.ok(want.every((v, i) => v === got[i]), 'the same picture');
      picture(g); assert.equal(await up.settled(gl, () => false, 20000), true, 'waited for with the page free (P-2042)'); assert.equal(await up.settled(gl, () => true), false, 'nobody waits for a view that is gone'); assert.equal(await up.settled({}), false, 'a context without fences');
      const gone = made(); let asked = 0; const few = await up.upload({ THREE, renderer, geometries: [gone], least: 1, piece: 10000, stopped: () => ++asked > 3 }); assert.ok(few > 0 && few < 6, 'a view that is gone stops it: ' + few);
      for (const x of [plain, g, gone]) x.dispose();
      return `${pieces} pieces of ${Math.round(all / 1000)} kB`;
    } finally { target.dispose(); renderer.dispose(); renderer.forceContextLoss(); }
  }, 60000);

  test('turns: the map from the view to the model gives the same point by its rows (P-1906)', async (assert) => {
    const plans = await D.ensure(['kontrollera'], () => D.require('data/photo-plans')); const to = (p) => [2 * p[0] - p[2] + 100, p[1] + 0.5 * p[2] - 7, p[2] * 3 + p[0]];
    const map = plans.affineOf(to); const p = [1.5, -2, 4]; const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
    assert.ok(near(map(1.5, -2, 4), to(p)) && near(map.rows.map((r) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + r[3]), to(p)), JSON.stringify(map.rows));
    return 'ok';
  });

  test('turns: a file becomes a Blob in turns with the same bytes, and a buffer just read is not copied when it is whole (P-1925)', async (assert) => {
    const turns = D.require('platform/turns'); const big = new Uint8Array(9 * 1024 * 1024 + 7); for (let i = 0; i < big.length; i += 997) big[i] = i % 251; big[big.length - 1] = 9;
    const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]); const read = async (b) => new Uint8Array(await b.arrayBuffer());
    const blob = await turns.blob(big, 'application/x-step'); assert.equal(blob.type, 'application/x-step'); assert.ok(same(await read(blob), big), 'every byte in its place');
    assert.ok(same(await read(await turns.blob(big.subarray(5, 5000005))), big.subarray(5, 5000005)), 'only the part given'); assert.ok(same(await read(await turns.blob(big.buffer)), big), 'a buffer');
    assert.equal(await (await turns.blob('hej å')).text(), 'hej å'); assert.equal((await turns.blob(new Uint8Array(0))).size, 0);
    assert.ok(await turns.own(big) === big.buffer, 'itself'); const part = await turns.own(big.subarray(2, 12)); assert.ok(part !== big.buffer && part.byteLength === 10 && same(new Uint8Array(part), big.subarray(2, 12)), 'a part is copied');
    return 'ok';
  }, 60000);
})();
