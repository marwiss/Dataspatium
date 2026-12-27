// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the clash check (analysis/clash-core, analysis/clash, the tool Kollisioner in Analysera): the core on boxes with
 * known answers, the whole way through web-ifc in the IFC worker on a small file (a beam through a wall, a slab that only
 * touches it, a wall far away), the BCF file read back, the mark in the model and the latest result on the card. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const core = D.require('analysis/clash-core').create();
  const clash = D.require('analysis/clash');
  const datasets = D.require('data/datasets');
  const selection = D.require('data/selection');
  const validation = D.require('data/ifc-validation');
  const idb = D.require('platform/storage/idb');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  async function withApp(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      return await fn(shell, root);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }
  /** A box as a closed mesh: eight corners, twelve triangles. */
  function box(x0, y0, z0, x1, y1, z1) {
    const pos = [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1];
    const idx = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
    return core.part(new Float64Array(pos), new Uint32Array(idx));
  }
  const el = (id, ...parts) => Object.assign(core.element(id, parts), { key: 'm:' + id, model: 0 });
  const near = (v, want, eps) => Math.abs(v - want) <= eps;

  test('clash: the core finds a beam through a wall, and not faces that only touch', async (assert) => {
    const wall = el(1, box(-2.5, -0.1, 0, 2.5, 0.1, 3));
    const beam = el(2, box(-0.15, -1, 1, 0.15, 1, 1.4));
    const slab = el(3, box(-3, -3, -0.2, 3, 3, 0));
    const far = el(4, box(10, 10, 0, 12, 10.2, 3));
    const res = core.clash([wall, slab, far], [beam, slab, far], { mode: 'intersection', tolerance: 0.002 });
    assert.equal(res.clashes.length, 1, JSON.stringify(res.clashes.map((c) => [c.a, c.b, c.kind, c.depth])));
    const c = res.clashes[0];
    assert.deepEqual([c.a, c.b].sort(), [1, 2]);
    assert.equal(c.kind, 'intersection');
    assert.ok(near(c.depth, 0.2, 0.002), 'the depth is the wall\'s thickness: ' + c.depth);
    assert.ok(c.point[1] >= -0.1 && c.point[1] <= 0.1 && c.point[2] >= 1 && c.point[2] <= 1.4, 'the point is where they meet: ' + c.point);
    assert.ok(res.pairs >= 2, 'the slab and the wall were a pair, and only touch');
    return `${res.pairs} pairs`;
  });

  test('clash: an element drawn twice is a probable duplicate, not one more clash of its kind (P-1073)', (assert) => {
    const wall = el(1, box(0, 0, 0, 5, 0.2, 3)); const twice = el(2, box(0.01, 0, 0, 5, 0.2, 3)); const crossing = el(3, box(2, -1, 0, 2.2, 1, 3));
    const got = core.clash([wall, crossing], [twice, crossing], { mode: 'intersection', tolerance: 0.002 }).clashes;
    const of = (a, b) => got.find((c) => [c.a, c.b].sort().join() === [a, b].join());
    assert.ok(of(1, 2).twin && !of(1, 3).twin && !of(2, 3).twin, JSON.stringify(got.map((c) => [c.a, c.b, c.twin])));
    const side = (typ) => ({ id: 1, guid: '', typ, namn: '' });
    assert.equal(clash.twinOf({ kind: 'contained', a: side('IfcWall'), b: side('IfcWall') }, true).kind, 'twin');
    assert.equal(clash.twinOf({ kind: 'contained', a: side('IfcWall'), b: side('IfcCovering') }, true).kind, 'contained', 'two classes in one place are something else');
    assert.equal(clash.twinOf({ kind: 'contained', a: side('IfcWall'), b: side('IfcWall') }, false).kind, 'contained');
    assert.ok(t('clash.kind.twin') !== 'clash.kind.twin');
  });

  test('clash: pairs that only touch are a list of their own with the area they share, out of the clashes also with a clearance (P-845)', async (assert) => {
    const wall = el(1, box(-2.5, -0.1, 0, 2.5, 0.1, 3)); const beam = el(2, box(-0.15, -1, 1, 0.15, 1, 1.4)); const slab = el(3, box(-3, -3, -0.2, 3, 3, 0));
    const lifted = el(4, box(4, 0, 0.001, 5, 1, 1)); const floor = el(5, box(3.5, -1, -0.2, 6, 2, 0)); const corner = el(6, box(2.5, 0.1, 0, 3, 1, 3));
    const a = [wall, beam, slab, lifted, floor, corner];
    const o = { mode: 'intersection', tolerance: 0.002, touches: true };
    const res = core.clash(a, a, o);
    assert.deepEqual(res.clashes.map((c) => [c.a, c.b].sort().join('-')), ['1-2'], 'the clashes are the same as without');
    const of = (r) => Object.fromEntries(r.touches.map((c) => [[c.a, c.b].sort().join('-'), c]));
    const got = of(res);
    assert.deepEqual(Object.keys(got).sort(), ['1-3', '3-6', '4-5'], 'the wall and the corner on the slab, and the box a millimetre above its floor; not the wall and the corner that share an edge');
    assert.ok(near(got['1-3'].area, 1, 1e-6), 'five metres by twenty centimetres: ' + got['1-3'].area);
    assert.ok(near(got['4-5'].area, 1, 1e-6), String(got['4-5'].area));
    assert.ok(got['1-3'].point.every((v, i) => near(v, [0, 0, 0][i], 1e-6)), 'the middle of what they share: ' + got['1-3'].point);
    const clear = core.clash(a, a, { mode: 'clearance', clearance: 0.05, tolerance: 0.002, touches: true });
    assert.deepEqual(Object.keys(of(clear)).sort(), ['1-3', '3-6', '4-5']);
    assert.ok(!clear.clashes.some((c) => [c.a, c.b].sort().join('-') === '1-3'), 'a wall on its slab is not too near it');
    assert.equal(core.clash(a, a, { mode: 'intersection', tolerance: 0.002 }).touches, undefined, 'only when asked for');
    // Turned out of the axes and with one body's triangles the other way round, the area is the same.
    const turn = (E, flip) => { for (const P of E.parts) { const p = Array.from(P.pos); for (let i = 0; i < p.length; i += 3) { const [x, y, z] = p.slice(i, i + 3); const c = Math.cos(0.4); const s = Math.sin(0.4); p[i] = x; p[i + 1] = y * c - z * s; p[i + 2] = y * s + z * c; }
      const ix = Array.from(P.idx); if (flip) for (let i = 0; i < ix.length; i += 3) { const k = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = k; } return el(E.id, core.part(new Float64Array(p), new Uint32Array(ix))); } return E; };
    const two = core.contact(turn(wall, false), turn(slab, true), 0.002);
    assert.ok(two && near(two.area, 1, 1e-6), JSON.stringify(two));
    return 'three pairs touch';
  });

  test('clash: the tolerance, a box inside another, the clearance and an element of two parts', async (assert) => {
    const a = el(1, box(0, 0, 0, 1, 1, 1));
    const shallow = el(2, box(0.999, 0.2, 0.2, 2, 0.8, 0.8));
    assert.equal(core.pair(a, shallow, { tolerance: 0.002 }), null, 'one millimetre of overlap is below two');
    const hit = core.pair(a, shallow, { tolerance: 0.0005 });
    assert.ok(hit && near(hit.depth, 0.001, 0.0002), 'and above half a millimetre: ' + JSON.stringify(hit));
    const inner = el(3, box(0.4, 0.4, 0.4, 0.6, 0.6, 0.6));
    const inside = core.pair(a, inner, { tolerance: 0.002 });
    assert.equal(inside && inside.kind, 'contained');
    assert.ok(near(inside.depth, 0.4, 0.002), 'every corner of the inner box lies 0.4 from the outer surface: ' + inside.depth);
    const gap = el(4, box(1.03, 0, 0, 2, 1, 1));
    assert.equal(core.pair(a, gap, { mode: 'intersection' }), null, 'a gap is no intersection');
    const close = core.pair(a, gap, { mode: 'clearance', clearance: 0.05 });
    assert.ok(close && close.kind === 'clearance' && near(close.distance, 0.03, 1e-6), JSON.stringify(close));
    assert.equal(core.pair(a, gap, { mode: 'clearance', clearance: 0.02 }), null, 'further than the clearance');
    // Two overlapping parts of one element: a point inside both is still inside the element.
    const window = el(5, box(0, 0, 0, 1, 0.2, 1), box(0.5, 0, 0, 1.5, 0.2, 1));
    const pin = el(6, box(0.7, -0.5, 0.45, 0.8, 0.7, 0.55));
    const through = core.pair(window, pin, { tolerance: 0.002 });
    assert.ok(through && through.kind === 'intersection' && near(through.depth, 0.1, 0.002), JSON.stringify(through));
    // An open mesh (a box without its top) around a small closed box: "inside" is not defined, and a ray out through the gap
    // says outside, so no clash is made up. A closed element still finds a beam through it when the beam's mesh is open.
    const openBox = box(-1, -1, -1, 1, 1, 1);
    const lidless = el(7, core.part(openBox.pos, new Uint32Array(Array.from(openBox.idx).slice(0, 6).concat(Array.from(openBox.idx).slice(12)))));
    assert.equal(core.pair(lidless, el(8, box(0.4, 0.4, 0.4, 0.6, 0.6, 0.6)), { tolerance: 0.002 }), null, 'nothing inside an open mesh');
    const wall2 = el(9, box(-2.5, -0.1, 0, 2.5, 0.1, 3));
    const beamBox = box(-0.15, -1, 1, 0.15, 1, 1.4);
    const openBeam = el(10, core.part(beamBox.pos, new Uint32Array(Array.from(beamBox.idx).slice(0, 6).concat(Array.from(beamBox.idx).slice(12)))));
    const open = core.pair(wall2, openBeam, { tolerance: 0.002 });
    assert.ok(open && near(open.depth, 0.1, 0.002), 'the open beam still pierces the closed wall: ' + JSON.stringify(open));
    // Sets that share elements: each pair once, never an element against itself.
    const list = core.candidates([a, shallow, inner], [a, shallow, inner], 0);
    assert.equal(list.length, 2, list.map((p) => p[0].id + '-' + p[1].id).join(' '));
    return 'ok';
  });

  /** A body raised from an outline (counter-clockwise, its triangles given), `turn` radians about the vertical axis. */
  function raised(outline, faces, z0, z1, turn = 0) {
    const n = outline.length; const pos = []; const idx = [];
    const cos = Math.cos(turn); const sin = Math.sin(turn);
    for (const z of [z0, z1]) for (const [x, y] of outline) pos.push(x * cos - y * sin, x * sin + y * cos, z);
    for (const [a, b, c] of faces) idx.push(a, c, b, n + a, n + b, n + c);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(i, j, n + j, i, n + j, n + i); }
    return core.part(new Float64Array(pos), new Uint32Array(idx));
  }
  const wallAt = (x0, y0, x1, y1, turn = 0, z0 = 0, z1 = 3) => raised([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], [[0, 1, 2], [0, 2, 3]], z0, z1, turn);
  const TURNS = [0, 0.3, Math.PI / 4, 2];

  test('clash: bodies whose faces lie in each other\'s overlap, and those that only touch do not', async (assert) => {
    // A wall 5 m long, 0.2 m thick and 3 m high, against another that shares some of its planes. The depth wanted (0: any), or null.
    const cases = /** @type {Array<[string, number[], number|null]>} */ ([
      ['the same wall', [0, 0, 5, 0.2], 0.2],
      ['moved lengthwise', [0.5, 0, 5.5, 0.2], 0.2],
      ['into it by half the thickness', [0, 0.1, 5, 0.3], 0.1],
      ['raised a metre', [0, 0, 5, 0.2, 1, 4], 0.2],
      ['a shorter one inside, its faces in the wall\'s', [1, 0, 2, 0.2], 0.2],
      ['inside, one face shared', [1, 0, 2, 0.1, 1, 2], 0.1],
      ['5 mm into it', [0, 0.195, 5, 0.395], 0.005],
      ['a corner that overlaps', [4.8, 0, 5, 3], 0.2],
      ['a corner that overlaps, the other past it', [4.8, -0.5, 5.3, 3], 0.2],
      ['a corner that overlaps by half', [4.9, -1, 5.4, 3], 0.1],
      ['a corner of three faces', [4.9, 0.1, 6, 1, 2.9, 4], 0.1],
      ['a beam through it', [1, -1, 1.3, 1, 1, 1.4], 0.2],
      ['a beam\'s end 50 mm in', [1, 0.15, 1.3, 1, 1, 1.4], 0.05],
      ['a wall that ends in its middle', [2, 0.1, 2.2, 3], 0.1],
      ['side by side', [0, 0.2, 5, 0.4], null],
      ['end to end', [5, 0, 10, 0.2], null],
      ['on top', [0, 0, 5, 0.2, 3, 6], null],
      ['a T', [2, 0.2, 2.2, 3], null],
      ['a corner of 90 degrees', [5, 0, 5.2, 3], null],
      ['only an edge', [5, 0.2, 10, 0.4], null],
      ['only a point', [5, 0.2, 10, 0.4, 3, 6], null],
      ['1.5 mm into it, below the tolerance', [0, 0.1985, 5, 0.3985], null],
    ]);
    for (const turn of TURNS) {
      const wall = el(1, wallAt(0, 0, 5, 0.2, turn));
      for (const [name, [x0, y0, x1, y1, z0, z1], depth] of cases) {
        const other = el(2, wallAt(x0, y0, x1, y1, turn, z0, z1));
        for (const [a, b] of [[wall, other], [other, wall]]) {
          const got = core.pair(a, b, { tolerance: 0.002 });
          const told = `${name}, turned ${turn}: ${JSON.stringify(got)}`;
          if (depth === null) { assert.equal(got, null, told); continue; }
          assert.ok(got && got.kind === 'intersection' && (depth ? near(got.depth, depth, depth * 0.05 + 0.0002) : got.depth > 0.002), told);
          // The point lies in both.
          const x = got.point[0] * Math.cos(turn) + got.point[1] * Math.sin(turn); const y = got.point[1] * Math.cos(turn) - got.point[0] * Math.sin(turn);
          assert.ok(x >= Math.max(0, x0) - 1e-6 && x <= Math.min(5, x1) + 1e-6 && y >= Math.max(0, y0) - 1e-6 && y <= Math.min(0.2, y1) + 1e-6, 'the point: ' + told);
        }
      }
      const within = core.pair(wall, el(3, wallAt(1, 0.05, 2, 0.15, turn, 1, 2)), { tolerance: 0.002 });
      assert.ok(within && within.kind === 'contained' && near(within.depth, 0.1, 0.003), 'one wholly inside is as deep as it is thick: ' + JSON.stringify(within));
    }
    // A thin pin through a wall is no milder than before: half the wall, though the pin itself is thinner.
    const pin = core.pair(el(1, wallAt(0, 0, 5, 0.2)), el(2, wallAt(1, -1, 1.02, 1, 0, 1, 1.02)), { tolerance: 0.002 }); assert.ok(pin && near(pin.depth, 0.1, 0.001), JSON.stringify(pin));
    // The clearance check finds the same overlap, and still calls a wall beside it a clearance of nothing.
    const wall = el(1, wallAt(0, 0, 5, 0.2));
    const both = core.pair(wall, el(2, wallAt(0, 0.1, 5, 0.3)), { mode: 'clearance', tolerance: 0.002, clearance: 0.05 });
    assert.ok(both && both.kind === 'intersection' && near(both.depth, 0.1, 0.006), JSON.stringify(both));
    const beside = core.pair(wall, el(2, wallAt(0, 0.2, 5, 0.4)), { mode: 'clearance', tolerance: 0.002, clearance: 0.05 });
    assert.ok(beside && beside.kind === 'clearance' && near(beside.distance, 0, 1e-6), JSON.stringify(beside));
    return `${cases.length} placings, ${TURNS.length} turns, both ways`;
  });

  test('clash: an L-shaped body, a pipe in its sleeve and elements of several parts, where faces coincide', async (assert) => {
    const outline = [[0, 0], [4, 0], [4, 0.2], [0.2, 0.2], [0.2, 3], [0, 3]];
    const faces = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]];
    for (const turn of TURNS) {
      const bend = el(1, raised(outline, faces, 0, 3, turn));
      const told = (got) => `turned ${turn}: ${JSON.stringify(got)}`;
      const against = (...p) => core.pair(bend, el(2, ...p), { tolerance: 0.002 });
      const same = against(raised(outline, faces, 0, 3, turn));
      assert.ok(same && same.depth >= 0.19, 'the same L ' + told(same));
      const leg = against(wallAt(0, 1, 0.2, 5, turn));
      assert.ok(leg && near(leg.depth, 0.2, 0.01), 'a wall in one leg ' + told(leg));
      // In the L's box, against both inner faces, and still outside it.
      const nook = against(wallAt(0.2, 0.2, 2, 2, turn));
      assert.equal(nook, null, 'in the inner corner ' + told(nook));
      const parts = against(wallAt(0.2, 0.2, 2, 2, turn), wallAt(3, 0, 4, 0.2, turn));
      assert.ok(parts && near(parts.depth, 0.2, 0.01), 'one part of two overlaps ' + told(parts));
    }
    // A pipe exactly as wide as the hole of its sleeve touches it all round.
    const ring = (inner, outer, n) => {
      const pos = []; const idx = [];
      const radii = inner ? [outer, inner] : [outer];
      for (const z of [0, 1]) for (const r of radii) for (let i = 0; i < n; i++) pos.push(r * Math.cos(2 * Math.PI * i / n), r * Math.sin(2 * Math.PI * i / n), z);
      const at = (z, r, i) => (z * radii.length + r) * n + (i % n);
      const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
      for (let i = 0; i < n; i++) {
        quad(at(0, 0, i), at(0, 0, i + 1), at(1, 0, i + 1), at(1, 0, i));
        if (inner) {
          quad(at(0, 1, i + 1), at(0, 1, i), at(1, 1, i), at(1, 1, i + 1));
          quad(at(1, 0, i), at(1, 0, i + 1), at(1, 1, i + 1), at(1, 1, i));
          quad(at(0, 0, i + 1), at(0, 0, i), at(0, 1, i), at(0, 1, i + 1));
        } else if (i > 0 && i < n - 1) idx.push(at(0, 0, 0), at(0, 0, i + 1), at(0, 0, i), at(1, 0, 0), at(1, 0, i), at(1, 0, i + 1));
      }
      return core.part(new Float64Array(pos), new Uint32Array(idx));
    };
    const sleeve = el(1, ring(0.1, 0.12, 24));
    assert.equal(core.pair(sleeve, el(2, ring(0, 0.1, 24)), { tolerance: 0.002 }), null, 'the pipe fills the hole');
    const solid = core.pair(el(1, ring(0, 0.1, 24)), el(2, ring(0, 0.1, 24)), { tolerance: 0.002 });
    assert.ok(solid && solid.depth > 0.18, 'the same pipe twice: ' + JSON.stringify(solid));
    return 'ok';
  });

  test('clash: a large block, first with walls that only touch, then drawn twice', async (assert) => {
    // Rooms of 4 x 4 m on eight storeys: walls end to end and in T, slabs between them.
    const block = (from) => {
      const out = [];
      for (let s = 0; s < 8; s++) for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) {
        const x = i * 4; const y = j * 4; const z = s * 3;
        const put = (p) => { const id = from + out.length; out.push(el(id, p)); };
        put(wallAt(x, y, x + 4, y + 0.2, 0.5, z, z + 2.8));
        put(wallAt(x, y + 0.2, x + 0.2, y + 4, 0.5, z, z + 2.8));
        put(wallAt(x, y, x + 4, y + 4, 0.5, z + 2.8, z + 3));
      }
      return out;
    };
    const one = block(1); const two = block(100001);
    let t0 = performance.now();
    const touching = core.clash(one, one, { mode: 'intersection', tolerance: 0.002 });
    const first = Math.round(performance.now() - t0);
    assert.equal(touching.clashes.length, 0, JSON.stringify(touching.clashes.slice(0, 3)));
    assert.ok(touching.pairs > one.length * 3, 'the neighbours were tried: ' + touching.pairs);
    t0 = performance.now();
    const twice = core.clash(one, two, { mode: 'intersection', tolerance: 0.002 });
    const second = Math.round(performance.now() - t0);
    assert.equal(twice.clashes.length, one.length, 'each element with its double, once, and nothing else');
    assert.ok(twice.clashes.every((c) => Math.abs(c.a - c.b) === 100000 && near(c.depth, 0.2, 0.02)), JSON.stringify(twice.clashes.slice(0, 2)));
    return `${one.length} elements: ${touching.pairs} pairs in ${first} ms, ${twice.pairs} pairs in ${second} ms`;
  });

  /**
   * A small IFC file in metres: a wall, a beam through it, a slab under it that only touches, and a wall far away. With `bar` also
   * two reinforcing bars as swept disks (a polyline, and a bent indexed poly curve) through the beam and clear of the wall; with
   * `layered` also a wall at x = 10 m made of two IfcBuildingElementPart layers, with an opening on the wall and a beam through it.
   * (`layered: 'closed'` leaves the opening unattached, so the beam goes through the layers.)
   * @param {{bar?: boolean, layered?: boolean|string}} [opts]
   */
  function crashFile(opts = {}) {
    const lines = []; let next = 1;
    const add = (s) => { const id = next++; lines.push(`#${id}=${s};`); return id; };
    const g = (n) => ('0Clash' + String(n).padStart(16, '0')).slice(0, 22);
    const origin = add('IFCCARTESIANPOINT((0.,0.,0.))'); const zDir = add('IFCDIRECTION((0.,0.,1.))'); const xDir = add('IFCDIRECTION((1.,0.,0.))');
    const world = add(`IFCAXIS2PLACEMENT3D(#${origin},#${zDir},#${xDir})`);
    const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${world},$)`);
    const units = add(`IFCUNITASSIGNMENT((#${add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')}))`);
    const project = add(`IFCPROJECT('${g(1)}',$,'Krockprov',$,$,$,$,(#${ctx}),#${units})`);
    const site = add(`IFCSITE('${g(2)}',$,'Tomt',$,$,$,$,$,.ELEMENT.,$,$,$,$,$)`);
    const building = add(`IFCBUILDING('${g(3)}',$,'Hus',$,$,$,$,$,.ELEMENT.,$,$,$)`);
    const storey = add(`IFCBUILDINGSTOREY('${g(4)}',$,'Plan 1',$,$,$,$,$,.ELEMENT.,0.)`);
    add(`IFCRELAGGREGATES('${g(5)}',$,$,$,#${project},(#${site}))`);
    add(`IFCRELAGGREGATES('${g(6)}',$,$,$,#${site},(#${building}))`);
    add(`IFCRELAGGREGATES('${g(7)}',$,$,$,#${building},(#${storey}))`);
    const solid = (x, y, z, dx, dy, h) => {
      const at = add(`IFCAXIS2PLACEMENT3D(#${add(`IFCCARTESIANPOINT((${x},${y},${z}))`)},#${zDir},#${xDir})`);
      const place = add(`IFCLOCALPLACEMENT($,#${at})`);
      const prof = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${add(`IFCAXIS2PLACEMENT2D(#${add('IFCCARTESIANPOINT((0.,0.))')},$)`)},${dx},${dy})`);
      const ext = add(`IFCEXTRUDEDAREASOLID(#${prof},#${add(`IFCAXIS2PLACEMENT3D(#${origin},$,$)`)},#${zDir},${h})`);
      const rep = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${ext}))`)}))`);
      return { place, rep };
    };
    const w = solid('0.', '0.', '0.', '5.', '0.2', '3.');
    const wall = add(`IFCWALL('${g(10)}',$,'Vagg 1',$,$,#${w.place},#${w.rep},$,$)`);
    const b = solid('0.', '0.', '1.', '0.3', '2.', '0.4');
    const beam = add(`IFCBEAM('${g(11)}',$,'Balk 1',$,$,#${b.place},#${b.rep},$,$)`);
    const s = solid('0.', '0.', '-0.2', '6.', '6.', '0.2');
    const slab = add(`IFCSLAB('${g(12)}',$,'Platta 1',$,$,#${s.place},#${s.rep},$,$)`);
    const f = solid('20.', '20.', '0.', '5.', '0.2', '3.');
    const farWall = add(`IFCWALL('${g(13)}',$,'Vagg 2',$,$,#${f.place},#${f.rep},$,$)`);
    const contained = [wall, beam, slab, farWall];
    if (opts.bar) {
      const at = add(`IFCAXIS2PLACEMENT3D(#${add('IFCCARTESIANPOINT((0.,0.5,1.2))')},#${zDir},#${xDir})`);
      const place = add(`IFCLOCALPLACEMENT($,#${at})`);
      const line = add(`IFCPOLYLINE((#${add('IFCCARTESIANPOINT((-1.,0.,0.))')},#${add('IFCCARTESIANPOINT((1.,0.,0.))')}))`);
      const disk = add(`IFCSWEPTDISKSOLID(#${line},0.008,$,$,$)`);
      const rep = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','AdvancedSweptSolid',(#${disk}))`)}))`);
      contained.push(add(`IFCREINFORCINGBAR('${g(15)}',$,'Jarn 1',$,$,#${place},#${rep},$,'B500B',0.016,$,2.,.MAIN.,.TEXTURED.)`));
      // A bent bar: a line, a quarter arc and a line up, as an indexed poly curve (IFC4).
      const at2 = add(`IFCAXIS2PLACEMENT3D(#${add('IFCCARTESIANPOINT((0.,-0.5,1.2))')},#${zDir},#${xDir})`);
      const place2 = add(`IFCLOCALPLACEMENT($,#${at2})`);
      const pts = add('IFCCARTESIANPOINTLIST3D(((-1.,0.,0.),(0.5,0.,0.),(0.5707,0.,0.0293),(0.6,0.,0.1),(0.6,0.,0.5)),$)');
      const bent = add(`IFCINDEXEDPOLYCURVE(#${pts},(IFCLINEINDEX((1,2)),IFCARCINDEX((2,3,4)),IFCLINEINDEX((4,5))),.F.)`);
      const disk2 = add(`IFCSWEPTDISKSOLID(#${bent},0.006,$,$,$)`);
      const rep2 = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','AdvancedSweptSolid',(#${disk2}))`)}))`);
      contained.push(add(`IFCREINFORCINGBAR('${g(16)}',$,'Jarn 2',$,$,#${place2},#${rep2},$,'B500B',0.012,$,2.,.LIGATURE.,.TEXTURED.)`));
    }
    if (opts.layered) {
      // web-ifc 0.0.79 and later cut an opening on a wall also through the parts the wall aggregates.
      const at = add(`IFCAXIS2PLACEMENT3D(#${add('IFCCARTESIANPOINT((10.,0.,0.))')},#${zDir},#${xDir})`);
      const layered = add(`IFCWALL('${g(20)}',$,'Vagg 3',$,$,#${add(`IFCLOCALPLACEMENT($,#${at})`)},$,$,$)`);
      const inner = solid('10.', '-0.05', '0.', '5.', '0.1', '3.');
      const outer = solid('10.', '0.05', '0.', '5.', '0.1', '3.');
      const p1 = add(`IFCBUILDINGELEMENTPART('${g(21)}',$,'Skikt 1',$,$,#${inner.place},#${inner.rep},$,$)`);
      const p2 = add(`IFCBUILDINGELEMENTPART('${g(22)}',$,'Skikt 2',$,$,#${outer.place},#${outer.rep},$,$)`);
      add(`IFCRELAGGREGATES('${g(23)}',$,$,$,#${layered},(#${p1},#${p2}))`);
      const o = solid('10.', '0.', '0.8', '1.', '0.6', '1.');
      const opening = add(`IFCOPENINGELEMENT('${g(24)}',$,'Hal',$,$,#${o.place},#${o.rep},$,.OPENING.)`);
      if (opts.layered !== 'closed') add(`IFCRELVOIDSELEMENT('${g(25)}',$,$,$,#${layered},#${opening})`);
      const b3 = solid('10.', '0.', '1.1', '0.2', '2.', '0.3');
      contained.push(layered, add(`IFCBEAM('${g(26)}',$,'Balk 3',$,$,#${b3.place},#${b3.rep},$,$)`));
    }
    if (opts.sheets) {
      // Vagg 1 of three layers of material in one body, as the app's own Hus ur mått has it.
      const layer = (thick, name) => add(`IFCMATERIALLAYER(#${add(`IFCMATERIAL('${name}',$,$)`)},${thick},$,$,$,$,$)`);
      const set = add(`IFCMATERIALLAYERSET((#${layer('0.02', 'Puts')},#${layer('0.165', 'Betong')},#${layer('0.015', 'Gips')}),'Yttervagg',$)`);
      add(`IFCRELASSOCIATESMATERIAL('${g(40)}',$,$,$,(#${wall}),#${add(`IFCMATERIALLAYERSETUSAGE(#${set},.AXIS2.,.POSITIVE.,-0.1,$)`)})`);
    }
    if (opts.sorted) {
      add(`IFCRELASSIGNSTOGROUP('${g(31)}',$,$,$,(#${beam}),$,#${add(`IFCSYSTEM('${g(30)}',$,'Stomme',$,$)`)})`);
      const value = (n, v) => add(`IFCPROPERTYSET('${g(n)}',$,'Pset_Prov',$,(#${add(`IFCPROPERTYSINGLEVALUE('Etapp',$,IFCLABEL('${v}'),$)`)}))`);
      add(`IFCRELDEFINESBYPROPERTIES('${g(34)}',$,$,$,(#${wall},#${slab}),#${value(32, 'Ett')})`); add(`IFCRELDEFINESBYPROPERTIES('${g(35)}',$,$,$,(#${farWall}),#${value(33, 'Tva')})`);
    }
    add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${g(14)}',$,$,$,(${contained.map((p) => '#' + p).join(',')}),#${storey})`);
    const head = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", "FILE_NAME('krock.ifc','2026-11-07T12:00:00',(''),(''),'Prov','Prov','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;'];
    return head.concat(lines, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n');
  }
  let modelDs = null;
  const guids = { wall: ('0Clash' + '10'.padStart(16, '0')).slice(0, 22), beam: ('0Clash' + '11'.padStart(16, '0')).slice(0, 22) };

  test('clash: through web-ifc in the worker, a beam through a wall in a small file', async (assert) => {
    const importer = D.require('io/import');
    modelDs = await importer.run(new File([crashFile()], 'krock.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Krockprov');
    created.push(modelDs.id);
    assert.equal(modelDs.kind, 'model');
    const all = await clash.run({ a: { datasetId: modelDs.id }, b: { datasetId: modelDs.id }, mode: 'intersection', tolerance: 0.002 });
    assert.equal(all.setA, 4, 'four building parts');
    assert.equal(all.clashes.length, 1, JSON.stringify(all.clashes.map((c) => [c.a.typ, c.b.typ, c.kind, c.depth])));
    const c = all.clashes[0];
    assert.deepEqual([c.a.guid, c.b.guid].sort(), [guids.wall, guids.beam].sort());
    assert.ok(near(c.depth, 0.2, 0.005), 'the wall\'s thickness: ' + c.depth);
    assert.ok(Math.abs(c.point[1]) <= 0.1 + 1e-6 && c.point[2] >= 1 - 1e-6 && c.point[2] <= 1.4 + 1e-6, 'in the model\'s coordinates, Z up: ' + c.point);
    const typed = await clash.run({ a: { datasetId: modelDs.id, types: ['IfcSlab'] }, b: { datasetId: modelDs.id, types: ['IfcWall'] }, mode: 'intersection' });
    assert.equal(typed.clashes.length, 0, 'the slab only touches the walls');
    const clear = await clash.run({ a: { datasetId: modelDs.id, types: ['IfcSlab'] }, b: { datasetId: modelDs.id, types: ['IfcWall'] }, mode: 'clearance', clearance: 0.01 });
    assert.equal(clear.clashes.length, 1, 'but it is closer than a centimetre to the near wall');
    const touch = await clash.run({ a: { datasetId: modelDs.id }, b: { datasetId: modelDs.id }, mode: 'clearance', clearance: 0.01, touches: true });
    assert.ok(touch.touches.length >= 1 && touch.touches.every((x) => x.a.guid && x.b.guid && x.area > 0), JSON.stringify(touch.touches));
    assert.ok(!touch.clashes.some((x) => [x.a.typ, x.b.typ].sort().join() === 'IfcSlab,IfcWall'), 'the slab under its wall is in the list of those that touch');
    assert.equal(clash.touchRow(touch.touches[0]).length, clash.TOUCH_COLUMNS.length);
    assert.equal(all.touches, null, 'not looked for unless asked');
    const table = clash.tableOf(all);
    assert.deepEqual(table.columns.map((x) => x.name), clash.COLUMNS.map((x) => x.name));
    const col = (name) => clash.COLUMNS.findIndex((x) => x.name === name);
    assert.ok(near(table.rows[0][col('djup_mm')], 200, 5), 'the depth in millimetres: ' + table.rows[0][col('djup_mm')]);
    const vp = clash.viewpointOf(c, { a: 'C0392B', b: '8F5A0B' });
    const cam = vp.perspective_camera;
    const to = [c.point[0] - cam.camera_view_point.x, c.point[1] - cam.camera_view_point.y, c.point[2] - cam.camera_view_point.z];
    const len = Math.hypot(to[0], to[1], to[2]);
    assert.ok(Math.abs(to[0] / len - cam.camera_direction.x) < 0.01 && Math.abs(to[2] / len - cam.camera_direction.z) < 0.01, 'the camera looks at the point');
    assert.ok(cam.camera_up_vector.z > 0.5, 'Z is up, as in IFC');
    assert.equal(vp.components.selection.length, 2);
    assert.equal(vp.components.coloring.length, 2);
    return `${all.pairs} pairs, ${all.seconds} s`;
  }, 120000);

  test('clash: insulation does not clash with its own pipe, but with others, and belongs to the installations (P-1580)', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'isolering.ifc' }); const ids = {};
    const part = (key, cls, kind, at, size) => (ids[key] = m.add(`${cls}('${m.G()}',$,'${key}',$,$,#${m.place(...at)},#${m.box(...size)},$,.${kind}.)`));
    part('Ror', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [0, 0, 0], [0.1, 0.1, 3]); part('Isolering', 'IFCCOVERING', 'INSULATION', [0, 0, 0], [0.3, 0.3, 3]);
    part('Kanal', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [3, 0, 0], [0.2, 0.2, 3]); part('Lamell', 'IFCCOVERING', 'INSULATION', [3, 0, 0], [0.4, 0.4, 3]);
    // Another pipe through the first one's insulation, and a wall with a cladding of its own that lies in it: the two belong together.
    part('Grannror', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [0.12, 0, 0], [0.1, 0.1, 3]); part('Vagg', 'IFCWALL', 'SOLIDWALL', [8, 0, 0], [3, 0.2, 3]); part('Skiva', 'IFCCOVERING', 'CLADDING', [8, 0.08, 0], [3, 0.1, 3]);
    m.aggregate(ids.Ror, [ids.Isolering]);
    for (const [host, covering] of [['Kanal', 'Lamell'], ['Vagg', 'Skiva']]) m.add(`IFCRELCOVERSBLDGELEMENTS('${m.G()}',$,$,$,#${ids[host]},(#${ids[covering]}))`);
    m.contain(m.storeys[0], ['Ror', 'Kanal', 'Lamell', 'Grannror', 'Vagg', 'Skiva'].map((k) => ids[k]));
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Isolering'); created.push(ds.id);
    const covers = await D.require('analysis/clash-coverings').read(ds.id);
    assert.deepEqual(Array.from(covers, ([id, host]) => [id, host.id]).sort((a, b) => a[0] - b[0]), [[ids.Isolering, ids.Ror], [ids.Lamell, ids.Kanal]], 'both ways of saying it, and not the wall\'s');
    const got = await clash.run({ a: { datasetId: ds.id }, b: { datasetId: ds.id }, mode: 'intersection', tolerance: 0.002 });
    const pairs = got.clashes.map((c) => [c.a.namn, c.b.namn].sort().join('+')).sort();
    assert.deepEqual(pairs, ['Grannror+Isolering'], JSON.stringify(pairs)); assert.equal(got.own, 3, 'the wall and its own cladding too, as on the server');
    const sorted = D.require('analysis/clash-triage').triage(got); const at = got.clashes.findIndex((c) => c.a.namn === 'Isolering' || c.b.namn === 'Isolering');
    assert.deepEqual([sorted[at].a, sorted[at].b], ['plu', 'plu'], 'installations, not architecture');
    assert.equal(D.require('analysis/clash-matrix').checkOf(got.clashes[at]).id, 'pipes-pipes');
    const near = await clash.run({ a: { datasetId: ds.id, types: ['IfcCovering'] }, b: { datasetId: ds.id, types: ['IfcPipeSegment', 'IfcDuctSegment'] }, mode: 'clearance', clearance: 0.05 });
    assert.ok(near.clashes.length && near.clashes.every((c) => c.b.namn === 'Grannror' || c.a.namn === 'Grannror'), JSON.stringify(near.clashes.map((c) => [c.a.namn, c.b.namn])));
    return 'ok';
  }, 120000);

  test('clash: the coordination matrix in two runs, each clash under its check (UL-124)', async (assert) => {
    const matrix = D.require('analysis/clash-matrix');
    const el = (typ, guid) => ({ typ, guid, id: guid.length, namn: '', datasetId: 'm' });
    const beam = el('IfcBeam', 'beam'); const wall = el('IfcWall', 'wall'); const duct = el('IfcDuctSegment', 'duct'); const chair = el('IfcFurniture', 'chair');
    assert.equal(matrix.checkOf({ a: duct, b: beam }).id, 'str-hvac', 'in either order');
    assert.equal(matrix.checkOf({ a: chair, b: wall }), null, 'furniture is in no check');
    assert.equal(matrix.checkOf({ a: wall, b: wall }), null, 'nor walls against walls');
    const hard = [{ a: beam, b: duct, kind: 'intersection', depth: 0.008 }, { a: beam, b: wall, kind: 'intersection', depth: 0.05 }];
    const near = [{ a: duct, b: beam, kind: 'clearance', distance: 0.03 }, { a: wall, b: beam, kind: 'clearance', distance: 0 }, { a: duct, b: wall, kind: 'clearance', distance: 0.01 }];
    const sorted = matrix.sortInto(hard, near);
    assert.deepEqual(sorted.map((c) => `${c.kind} ${c.check}`), ['intersection str-arc', 'clearance str-hvac'],
      'the beam 8 mm into the duct is under 10 mm but 30 mm is too near; the wall and beam are hard only; the duct needs no room from a wall');
    if (!modelDs) return 'skipped: no model';
    const result = await matrix.run({ a: modelDs.id, b: modelDs.id }, { typesOf: () => ['IfcWall', 'IfcBeam', 'IfcSlab', 'IfcSpace'] });
    assert.equal(result.spec.mode, 'matrix');
    assert.ok(!result.spec.a.types.includes('IfcSpace'), 'only the matrix\'s classes');
    assert.deepEqual(result.clashes.map((c) => c.check), ['str-arc'], 'the beam through the wall, and not the slab that touches it');
    assert.equal(result.checks.find((k) => k.id === 'str-arc').count, 1);
    const table = clash.tableOf(result);
    assert.equal(table.rows[0][clash.COLUMNS.findIndex((x) => x.name === 'prov')], 'str-arc');
    return `${result.pairs} pairs, ${result.seconds} s`;
  }, 120000);

  test('clash: the tool in Kontrollera runs, saves a BCF file that reads back, marks the elements and leaves its result on the card', async (assert) => {
    const files = D.require('platform/files');
    const saved = [];
    const original = files.download;
    files.download = (blob, name) => { saved.push({ blob, name }); };
    try {
      await withApp(async (shell, root) => {
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === modelDs.id), 3000, 'dataset');
        shell.store.set({ selectedId: modelDs.id, openModelTool: { datasetId: modelDs.id, tool: 'clash' } });
        shell.activate('kontrollera');
        const run = await waitFor(() => root.querySelector('[data-clash-run]'), 8000, 'the clash tool');
        assert.ok(root.textContent.includes(t('clash.hint')), 'nothing runs before the button');
        /** @type {any} */ (run).click();
        const result = await waitFor(() => root.querySelector('[data-clash-result]'), 60000, 'the result');
        assert.ok(result.textContent.includes(t('clash.note.one', { a: '4', b: '4', pairs: '', s: '' }).split('.')[0]), result.textContent);
        const listed = /** @type {any} */ (root.querySelector('[data-clash-list]'));
        listed.value = 'touches'; listed.dispatchEvent(new Event('change'));
        assert.ok(root.querySelector('[data-clash-touches-hint]'), 'those that touch are a list of their own');
        assert.ok(/** @type {any} */ (root.querySelector('[data-clash-table]')).rowCount >= 1, 'with the slab and its wall');
        assert.ok(/** @type {any} */ (root.querySelector('[data-clash-bcf]')).hasAttribute('disabled'), 'and are no issues');
        listed.value = 'clashes'; listed.dispatchEvent(new Event('change'));
        /** @type {any} */ (root.querySelector('[data-clash-bcf]')).click();
        const file = await waitFor(() => saved[0], 5000, 'the BCF file');
        assert.ok(/\.bcfzip$/.test(file.name), file.name);
        const read = await D.require('data/bcf-xml').read(await file.blob.arrayBuffer());
        assert.equal(read.topics.length, 1, JSON.stringify(Object.keys(read)));
        const invalid = await D.require('tests/bcf-schema-check').checkBlob(file.blob);
        if (invalid) assert.deepEqual(invalid, [], 'the clash file is valid BCF 3.0');
        const vps = read.viewpoints.filter((v) => v.topic_guid === read.topics[0].guid);
        assert.ok(vps.length === 1 && vps[0].perspective_camera, 'one viewpoint with a camera');
        const sel = (vps[0].components && vps[0].components.selection) || [];
        assert.deepEqual(sel.map((x) => x.ifc_guid).sort(), [guids.wall, guids.beam].sort());
        assert.ok(read.topics[0].title.includes('IfcWall') && read.topics[0].title.includes('IfcBeam'), read.topics[0].title);
        /** @type {any} */ (root.querySelector('[data-clash-more]')).items().find((x) => x.id === 'clash-mark').onSelect();
        await waitFor(() => shell.store.get().mode === 'bearbeta', 5000, 'Bearbeta');
        const chosen = selection.get();
        assert.ok(chosen && chosen.datasetId === modelDs.id && chosen.rowids.length === 2, 'the wall and the beam are marked');
        selection.clear();
        const kept = await validation.results(modelDs.id);
        assert.ok(kept.clash && kept.clash.count === 1 && kept.clash.mode === 'intersection', JSON.stringify(kept.clash));
        shell.activate('hantera');
        // The card reads the results after it is drawn.
        const card = await waitFor(() => { const c = root.querySelector('[data-card="validation"]'); return c && c.querySelector('[data-validation-clash]') && c.textContent.includes(t('clash.mode.intersection')) ? c : null; }, 5000, 'the card with the result');
        assert.ok(card.textContent.includes(t('validation.local.clash')), card.textContent);
      });
    } finally { files.download = original; }
    return 'ok';
  }, 120000);

  test('clash: the sides chosen by system, storey and property, run as chosen and saved by name with the model (P-953)', async (assert) => {
    const sides = D.require('analysis/clash-sides'); const store = D.require('data/clash-store'); const review = D.require('analysis/clash-review');
    const ds = await D.require('io/import').run(new File([crashFile({ sorted: true })], 'sidor.ifc'), { format: 'model' }, null, 'Krocksidor'); created.push(ds.id);
    const etapp = sides.keyOf('Pset_Prov', 'Etapp');
    const got = await sides.choices([ds.id], etapp);
    assert.deepEqual([got.storeys, got.systems, got.values, got.properties.some((p) => p.key === etapp)], [['Plan 1'], ['Stomme'], ['Ett', 'Tva'], true], JSON.stringify(got));
    const count = async (only) => (await clash.idsOf(ds.id, null, only)).length;
    assert.deepEqual([await count({ system: 'Stomme' }), await count({ storey: 'Plan 1' }), await count({ storey: 'Plan 2' }), await count({ property: etapp }), await count({ property: etapp, value: 'Ett' }), await count({ property: etapp, value: sides.NONE }), await count({ property: etapp, value: 'Ett', system: 'Stomme' })],
      [1, 4, 0, 3, 2, 1, 0], 'every condition holds, a value or none');
    const run = (only) => clash.run({ a: { datasetId: ds.id }, b: { datasetId: ds.id }, only, mode: 'intersection', tolerance: 0.002 });
    const hit = await run({ a: { system: 'Stomme' }, b: { property: etapp, value: 'Ett' } }); const miss = await run({ a: { system: 'Stomme' }, b: { property: etapp, value: 'Tva' } });
    assert.deepEqual([hit.setA, hit.setB, hit.clashes.length, miss.setB, miss.clashes.length], [1, 2, 1, 1, 0], 'the beam against the wall it goes through, and against the one far away');
    assert.ok(review.signature(hit) !== review.signature(miss) && review.signature(await run(null)) === 'here;intersection;0.002;', 'each is a check of its own, and one without conditions the same as before');
    const linked = await clash.run({ host: ds.id, files: [ds.id], within: true, only: { a: { system: 'Stomme' }, b: { property: etapp } }, mode: 'intersection' });
    assert.deepEqual([linked.setA, linked.setB, linked.clashes.length], [1, 3, 1], 'also among linked models');
    // The disciplines' matrix with the same conditions, in one model and among linked ones (P-1006).
    const matrix = D.require('analysis/clash-matrix'); const typesOf = () => ['IfcWall', 'IfcBeam', 'IfcSlab'];
    const grid = (only, more) => matrix.run(Object.assign({ only }, more || { a: ds.id, b: ds.id }), { typesOf }); const ett = { a: { system: 'Stomme' }, b: { property: etapp, value: 'Ett' } }; const tva = { a: { system: 'Stomme' }, b: { property: etapp, value: 'Tva' } };
    const [free, near, far, fed] = [await grid(null), await grid(ett), await grid(tva), await grid(ett, { host: ds.id, files: [ds.id], within: true })];
    assert.deepEqual([free, near, far, fed].map((r) => [r.setA, r.setB, r.clashes.map((c) => c.check).join()]), [[4, 4, 'str-arc'], [1, 2, 'str-arc'], [1, 1, ''], [1, 2, 'str-arc']]);
    assert.equal(new Set([free, near, far].map(review.signature)).size, 3, 'each matrix a check of its own');
    // The server knows classes only: they are asked for, and its report is held to the conditions (P-1006).
    const rows = (await D.require('data/datasets').ensureOpen(ds.id)).engine; const id = Object.fromEntries((await rows.exec("select namn, id, guid, typ from data where typ in ('IfcWall', 'IfcBeam', 'IfcSlab')"))[0].values.map((r) => [r[0], { id: Number(r[1]), guid: r[2], type: r[3], name: r[0], document_id: 'd', version_index: 1 }]));
    const hits = (...pairs) => clash.fromServer({ id: 'r', request: { mode: 'intersection', tolerance: 0.002 }, missing: 2, clashes: pairs.map(([a, b]) => ({ a: id[a], b: id[b], kind: 'intersection', depth: 0.2, point: [0, 0, 1] })) }, [{ datasetId: ds.id, documentId: 'd', versionIndex: 1 }]);
    const kept = { a: await clash.narrowed(ds.id, null, ett.a), b: await clash.narrowed(ds.id, null, ett.b) }; const none = { a: null, b: null };
    assert.deepEqual([kept.a.count, kept.a.types, kept.b.count, kept.b.types, await clash.narrowed(ds.id, null, {})], [1, ['IfcBeam'], 2, ['IfcSlab', 'IfcWall'], null]);
    const report = () => hits(['Vagg 1', 'Vagg 2'], ['Balk 1', 'Vagg 2'], ['Vagg 1', 'Balk 1'], ['Balk 1', 'Platta 1']); const held = clash.within(report(), kept, ett, none);
    assert.deepEqual([held.clashes.map((c) => c.index), held.setA, held.setB, held.missing], [[2, 3], 1, 2, 0], 'also with the sides the other way about in one file; the server\'s own numbers kept for its topics');
    assert.deepEqual(clash.within(report(), kept, ett, { a: null, b: ['IfcWall'] }).clashes.length, 2, 'the conditions of a side hold its class already');
    assert.deepEqual(clash.within(report(), { a: kept.a, b: null }, { a: ett.a, b: null }, { a: null, b: ['IfcWall'] }).clashes.map((c) => c.index), [1, 2], 'a side with a class alone');
    assert.ok(review.signature(held) !== review.signature(report()) && review.signature(held) !== review.signature(near));
    // The tool: the conditions chosen, the check saved, the fields emptied and the check chosen again. Two properties of one name are told apart by their sets.
    const real = sides.choices; sides.choices = async (...a) => { const x = await real(...a); return Object.assign({}, x, { properties: x.properties.concat([{ key: sides.keyOf('Pset_Annan', 'Etapp'), name: 'Etapp', set: 'Pset_Annan' }]), values: x.values.length ? x.values.concat('true', 'false') : x.values }); };
    try { await withApp(async (shell, root) => {
      const q = (sel) => /** @type {any} */ (root.querySelector(sel)); const set = (sel, v) => { q(sel).value = v; q(sel).dispatchEvent(new Event('change')); };
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 3000, 'dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'clash' } }); shell.activate('kontrollera');
      await waitFor(() => q('[data-clash-only-system="a"]'), 8000, 'the conditions'); assert.ok(!q('[data-clash-test]'), 'nothing saved yet');
      set('[data-clash-only-system="a"]', 'Stomme'); await waitFor(() => q('[data-clash-only-system="a"]').value === 'Stomme' && q('[data-clash-only]').open, 5000, 'the system kept, the section open');
      const named = Array.from(q('[data-clash-only-property="b"]').options, (/** @type {any} */ o) => o.label.trim()); assert.ok(named.includes('Etapp (Pset_Prov)') && named.includes('Etapp (Pset_Annan)') && !named.includes('Etapp'), named.join());
      set('[data-clash-only-property="b"]', etapp); await waitFor(() => q('[data-clash-only-value="b"]'), 5000, 'the values'); sides.choices = real;
      assert.deepEqual(Array.from(q('[data-clash-only-value="b"]').options, (/** @type {any} */ o) => o.label.trim()).slice(1, 5), ['Ett', 'Tva', t('common.yes'), t('common.no')], 'a yes or no in words (P-2988)');
      set('[data-clash-only-value="b"]', 'Ett'); await waitFor(() => q('[data-clash-only-value="b"]') && q('[data-clash-only-value="b"]').value === 'Ett', 5000, 'the value kept');
      q('[data-clash-test-save]').click(); const dialog = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open] dm-input'), 5000, 'the name'));
      dialog.value = 'Stomme mot etapp ett'; dialog.closest('dialog').querySelector('dm-button[variant="primary"] button').click();
      await waitFor(() => q('[data-clash-test]') && q('[data-clash-test]').value === 'Stomme mot etapp ett', 5000, 'the check saved');
      set('[data-clash-only-system="a"]', ''); await waitFor(() => q('[data-clash-only-system="a"]').value === '', 5000, 'another choice');
      set('[data-clash-test]', ''); await wait(300); set('[data-clash-test]', 'Stomme mot etapp ett'); await waitFor(() => q('[data-clash-only-system="a"]').value === 'Stomme' && q('[data-clash-only-value="b"]') && q('[data-clash-only-value="b"]').value === 'Ett', 5000, 'the saved check back');
      q('[data-clash-run] button, [data-clash-run]').click(); const result = await waitFor(() => q('[data-clash-result]'), 60000, 'the result');
      assert.ok(result.textContent.includes(t('clash.note.one', { a: '1', b: '2', pairs: '', s: '' }).split('.')[0]), result.textContent);
      // A side nothing falls in: the check says so, and not that it found no clash (P-2988).
      const go = () => q('[data-clash-run] button, [data-clash-run]').click(); set('[data-clash-only-system="b"]', 'Stomme'); await waitFor(() => q('[data-clash-only-system="b"]').value === 'Stomme', 5000, 'one more condition'); go();
      await waitFor(() => q('[data-clash-result]') && q('[data-clash-result]').textContent.includes(t('clash.note.empty', { sides: t('clash.set.b') })), 60000, 'which side is empty');
      set('[data-clash-only-system="b"]', ''); await waitFor(() => q('[data-clash-only-system="b"]').value === '', 5000, 'without it'); go(); await waitFor(() => q('[data-clash-table]') && q('[data-clash-table]').rowCount === 1, 60000, 'the clash again');
      // The list has a row of its own for the clashes, with what the check found (G497).
      const press = (el) => (el.querySelector('button') || el).click();
      press(q('[data-model-checks-back]')); await waitFor(() => q('[data-check-row="clash"][data-check-state="warn"]'), 8000, 'the row Krockar, in a group that opens for what it found');
      const card = await D.require('tests/open-check').open(root, 'clash'); await waitFor(() => card.querySelector('[data-clash-last="1"]'), 5000, 'what it found');
      // Away to the model and back: the list is there, with the fields it was made with (G496).
      await shell.activate('hantera'); await shell.activate('kontrollera'); press(await waitFor(() => q('[data-card="clash"] [data-clash-open]'), 20000, 'the card again'));
      await waitFor(() => q('[data-clash-result]') && q('[data-clash-only-system="a"]'), 20000, 'the list without a new run');
      assert.deepEqual([q('[data-clash-only-system="a"]').value, q('[data-clash-table]').rowCount, q('[data-clash-old]').hidden], ['Stomme', 1, true]);
      // Once the model is another, the list says it was made before the change.
      await shell.activate('hantera'); const own = await datasets.ensureOpen(ds.id);
      await D.require('data/model').replaceOriginal({ engine: own.engine, datasetId: ds.id }, new TextEncoder().encode(crashFile({ sorted: true }) + '\n'), 'sidor.ifc'); await datasets.save(ds.id);
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'clash' } }); await shell.activate('kontrollera');
      const old = await waitFor(() => q('[data-clash-old]') && !q('[data-clash-old]').hidden && q('[data-clash-old]'), 20000, 'the warning'); assert.ok(old.textContent.includes('Krocksidor'), old.textContent);
    }); } finally { sides.choices = real; }
    const saved = await store.tests(ds.id); assert.deepEqual([saved.length, saved[0].name, saved[0].spec.only.a.system], [1, 'Stomme mot etapp ett', 'Stomme']);
    // It travels with the model, but one with personal data in its name stays behind in a copy that is shared.
    await store.saveTest(ds.id, 'Prov 19850101-1236', saved[0].spec);
    const scan = await D.ensure(['share'], () => D.require('data/share-scan')); const copy = await datasets.importBytes(await scan.copy(ds.id, {}), { name: 'kopia' }); created.push(copy.id);
    assert.deepEqual((await store.tests(copy.id)).map((x) => x.name), ['Stomme mot etapp ett']);
    await store.saveTest(ds.id, 'Stomme mot etapp ett', null); assert.equal((await store.tests(ds.id)).length, 1, 'taken away');
    return 'ok';
  }, 120000);

  test('clash: a point of the 3D view in the model\'s own coordinates, as BCF cameras need it', async (assert) => {
    const draw = D.require('viz/model-draw');
    // web-ifc moved a model at SWEREF 99 TM coordinates near the origin; its coordination matrix holds the move (Y up).
    const moved = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -649998, -13, 6599999, 1];
    assert.deepEqual(draw.toIfc(moved, [0, 0, 0]), [649998, 6599999, 13], 'moved back, and Z up');
    assert.deepEqual(draw.toIfc(moved, [2, 3, -1]), [650000, 6600000, 16]);
    assert.deepEqual(draw.toIfc(null, [1, 2, 3]), [1, -3, 2], 'without a matrix only the axes turn');
    return 'ok';
  });

  test('clash: a server\'s report has no word on duplicates, so two elements of one class are measured here (P-1212)', async (assert) => {
    const importer = D.require('io/import'); const made = [];
    for (const name of ['server-a.ifc', 'server-b.ifc']) { const ds = await importer.run(new File([crashFile()], name, { type: 'application/octet-stream' }), { format: 'model' }, null, name); created.push(ds.id); made.push(ds); }
    const engine = (await D.require('data/datasets').ensureOpen(made[0].id)).engine;
    const ids = Object.fromEntries((await engine.exec("select namn, id from data where typ in ('IfcWall', 'IfcBeam', 'IfcSlab')"))[0].values.map((r) => [r[0], Number(r[1])]));
    const e = (doc, name, type) => ({ id: ids[name], guid: name, type, name, document_id: doc, version_index: 1 });
    const hit = (a, b, more) => Object.assign({ a, b, kind: 'intersection', depth: 0.2, point: [0, 0, 1] }, more);
    const report = { id: 'r', request: { mode: 'intersection', tolerance: 0.002 }, clashes: [hit(e('a', 'Vagg 1', 'IfcWall'), e('b', 'Vagg 1', 'IfcWall')), hit(e('a', 'Vagg 1', 'IfcWall'), e('b', 'Vagg 2', 'IfcWall')), hit(e('a', 'Vagg 1', 'IfcWall'), e('b', 'Balk 1', 'IfcBeam'))] };
    const models = made.map((ds, i) => ({ datasetId: ds.id, documentId: 'ab'[i], versionIndex: 1 }));
    const result = clash.fromServer(report, models); assert.deepEqual(result.clashes.map((c) => c.kind), ['intersection', 'intersection', 'intersection']);
    assert.equal(await clash.markTwins(result), 1); assert.deepEqual(result.clashes.map((c) => c.kind), ['twin', 'intersection', 'intersection'], JSON.stringify(result.clashes));
    // A server that says it itself is believed.
    report.clashes[1].twin = true; assert.deepEqual(clash.fromServer(report, models).clashes.map((c) => c.kind), ['intersection', 'twin', 'intersection']);
    return 'ok';
  }, 120000);

  test('clash: reinforcing bars swept along a polyline and a bent poly curve are drawn and clash with the beam they pass through', async (assert) => {
    const importer = D.require('io/import');
    const ds = await importer.run(new File([crashFile({ bar: true })], 'armering.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Armeringsprov');
    created.push(ds.id);
    const res = await clash.run({ a: { datasetId: ds.id, types: ['IfcReinforcingBar'] }, b: { datasetId: ds.id }, mode: 'intersection', tolerance: 0.002 });
    assert.equal(res.setA, 2, 'the straight and the bent bar');
    assert.equal(res.missing, 0, 'web-ifc draws both swept disks');
    assert.equal(res.clashes.length, 2, JSON.stringify(res.clashes.map((c) => [c.a.typ, c.b.typ, c.kind, c.depth])));
    for (const c of res.clashes) assert.deepEqual([c.a.typ, c.b.typ].sort(), ['IfcBeam', 'IfcReinforcingBar']);
    return `${res.pairs} pairs, ${res.seconds} s`;
  }, 120000);

  test('clash: an opening on a wall cuts the layers the wall is made of, so a beam through the opening clashes with neither', async (assert) => {
    const importer = D.require('io/import');
    const ds = await importer.run(new File([crashFile({ layered: true })], 'skikt.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Skiktprov');
    created.push(ds.id);
    const res = await clash.run({ a: { datasetId: ds.id, types: ['IfcBuildingElementPart'] }, b: { datasetId: ds.id, types: ['IfcBeam'] }, mode: 'intersection', tolerance: 0.002 });
    assert.equal(res.setA, 2, 'the two layers');
    assert.equal(res.missing, 0, 'both layers are drawn');
    assert.equal(res.clashes.length, 0, JSON.stringify(res.clashes.map((c) => [c.a.namn, c.b.namn, c.depth])));
    const closedDs = await importer.run(new File([crashFile({ layered: 'closed' })], 'skikt-stangd.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Skiktprov utan hål');
    created.push(closedDs.id);
    const closed = await clash.run({ a: { datasetId: closedDs.id, types: ['IfcBuildingElementPart'] }, b: { datasetId: closedDs.id, types: ['IfcBeam'] }, mode: 'intersection', tolerance: 0.002 });
    assert.equal(closed.clashes.length, 2, 'without the opening the beam goes through both layers');
    // The wall has its shape in its layers: tried through them, also when only the wall's class is chosen (P-2643).
    const { outcome } = await D.ensure(['kontrollera', 'docgen'], () => D.require('docgen/model-quality')); const said = (r) => [r.missing, r.parted, outcome('clash', clash.summaryOf(r)).state];
    const all = await clash.run({ a: { datasetId: ds.id }, b: { datasetId: ds.id }, mode: 'intersection', tolerance: 0.002 }); assert.deepEqual([all.missing, all.parted], [0, 0], 'everything against itself leaves nothing out');
    const both = await clash.run({ a: { datasetId: ds.id, types: ['IfcWall', 'IfcBuildingElementPart'] }, b: { datasetId: ds.id, types: ['IfcSlab'] }, mode: 'intersection', tolerance: 0.002 });
    assert.deepEqual(said(both), [0, 0, 'ok'], 'the wall through its layers');
    const walls = await clash.run({ a: { datasetId: ds.id, types: ['IfcWall'] }, b: { datasetId: ds.id, types: ['IfcSlab'] }, mode: 'intersection', tolerance: 0.002 });
    assert.deepEqual(said(walls), [0, 0, 'ok'], 'the layers come with the wall');
    assert.equal((await clash.run({ a: { datasetId: ds.id, types: ['IfcWall'] }, b: { datasetId: ds.id, types: ['IfcBuildingElementPart'] }, mode: 'intersection', tolerance: 0.002 })).parted, 0, 'also when they are on the other side'); const through = await clash.run({ a: { datasetId: closedDs.id, types: ['IfcWall'] }, b: { datasetId: closedDs.id, types: ['IfcBeam'] }, mode: 'intersection', tolerance: 0.002 }); assert.deepEqual(through.clashes.map((c) => [c.a.typ, (c.a.parts || []).length]).sort((x, y) => x[1] - y[1]), [['IfcWall', 0], ['IfcWall', 2]], 'one clash with the wall of one body, and one with the wall of layers, through both of them'); assert.equal(new Set(through.clashes.map((c) => c.a.id)).size, 2);
    // A curtain wall (1) of a frame (2) with panes (3, 4), a pane not drawn; 5 has neither shape nor parts.
    const wholes = async () => new Map([[1, [2]], [2, [3, 4]]]); const left = (sets) => clash.untried(sets, (id) => id === 3, wholes);
    assert.deepEqual([await left([[1, 2, 3, 4, 5]]), await left([[1, 2, 3], [3]]), await left([undefined, [3]])], [{ missing: 2, parted: 0 }, { missing: 0, parted: 1 }, { missing: 0, parted: 0 }]);
    return `${res.pairs} pairs, ${res.seconds} s`;
  }, 120000);

  test('clash: a beam through a wall of several layers of material clashes with it as with a whole wall, and the wall has its whole shape (G494)', async (assert) => {
    const importer = D.require('io/import'); const found = [];
    for (const sheets of [false, true]) {
      const ds = await importer.run(new File([crashFile({ sheets })], 'lager.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Lagerprov');
      created.push(ds.id);
      const res = await clash.run({ a: { datasetId: ds.id, types: ['IfcWall'] }, b: { datasetId: ds.id, types: ['IfcBeam'] }, mode: 'intersection', tolerance: 0.0005 });
      const { bytes } = await D.require('data/model').original(ds.id);
      const walls = await D.require('engines/ifc').bodies(bytes, ['IFCWALL']);
      found.push([res.clashes.map((c) => [c.a.namn, c.b.namn, c.kind, Math.round(c.depth * 1000)]), walls.map((b) => b.ix.length / 3)]);
    }
    assert.equal(found[0][0].length, 1, JSON.stringify(found));
    assert.deepEqual(found[1], found[0], 'the layers change nothing');
  }, 120000);

  test('clash: a clash keeps its key and its topic\'s guid run after run, in the file and on the server (UL-124)', async (assert) => {
    const bcfXml = D.require('data/bcf-xml');
    const side = (guid, id) => ({ datasetId: 'm', id, guid, typ: 'IfcWall', namn: '' });
    const c = { a: side('2O2Fr$t4X7Zf8NOew3FLOH', 7), b: side('0Clash0000000000000011', 9), kind: 'intersection', depth: 0.1, distance: null, point: [1, 2, 3] };
    const turned = { a: c.b, b: c.a, kind: 'contained', depth: 0.3, distance: null, point: [1, 2, 3.5] };
    assert.equal(clash.keyOf(c), clash.keyOf(turned), 'A and B swapped, deeper and now inside: the same clash');
    assert.ok(clash.keyOf(c) !== clash.keyOf(Object.assign({}, c, { kind: 'clearance' })), 'a clearance is another finding');
    assert.ok(clash.keyOf({ a: side('', 7), b: side('', 9), kind: 'intersection' }).includes('m#7'), 'without GlobalIds: the model and the id');
    const one = await clash.guidsOf(c, 'p/3x'); const again = await clash.guidsOf(turned, 'p/3x');
    assert.deepEqual(one, again, 'the same guids each time');
    assert.ok(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(one.topic), 'a UUID of version 8: ' + one.topic);
    assert.ok(one.topic !== one.viewpoint);
    assert.ok(one.topic !== (await clash.guidsOf(c, 'q/3x')).topic, 'another project gives another topic');
    const result = { clashes: [c] };
    const read = async () => bcfXml.read(await (await clash.bcfFile(result, { t, projectName: 'Prov', scope: 'p/3x' })).arrayBuffer());
    const first = await read(); const second = await read();
    assert.equal(first.topics[0].guid, one.topic, 'the file\'s topic has the guid');
    assert.equal(second.topics[0].guid, first.topics[0].guid, 'and a second file the same');
    assert.equal(first.viewpoints[0].guid, one.viewpoint);
    assert.equal(clash.tableOf(result).rows[0][clash.COLUMNS.findIndex((x) => x.name === 'nyckel')], clash.keyOf(c), 'the key in the table');
    // On a server (a stand-in that answers 409 for a guid it has, as Dataregium does): a second run makes nothing new.
    const topics = new Map(); const viewpoints = [];
    const server = {
      createTopic: async (_c, project, body) => { if (topics.has(body.guid)) throw Object.assign(new Error('409'), { status: 409 }); topics.set(body.guid, body); return { guid: body.guid }; },
      createViewpoint: async (_c, project, guid, vp) => { if (viewpoints.some((v) => v.vp.guid === vp.guid)) throw Object.assign(new Error('409'), { status: 409 }); viewpoints.push({ guid, vp }); return vp; },
      linkTopic: async () => {},
    };
    const opts = { t, scope: 'p/3x', type: 'Clash', status: 'Open' };
    assert.deepEqual(await clash.sendTopics(server, {}, 'p', [c], opts), { sent: 1, known: 0 });
    assert.deepEqual(await clash.sendTopics(server, {}, 'p', [turned, c], opts), { sent: 0, known: 2 }, 'the same clash, twice, is known');
    assert.ok(topics.has(one.topic) && topics.get(one.topic).topic_type === 'Clash', 'the topic has the guid from the key');
    assert.ok(viewpoints.length === 1 && viewpoints[0].vp.guid === one.viewpoint, 'and its viewpoint the viewpoint\'s');
    // A sending broken off between the topic and its viewpoint: the next one adds what is missing.
    viewpoints.length = 0; await clash.sendTopics(server, {}, 'p', [c], opts); assert.deepEqual(viewpoints.map((v) => [v.guid, v.vp.guid]), [[one.topic, one.viewpoint]], 'the viewpoint that never came');
    await assert.throws(() => clash.sendTopics({ createTopic: async () => { throw Object.assign(new Error('nej'), { status: 403 }); } }, {}, 'p', [c], opts), /nej/);
    return one.topic;
  });

  test('clash: the sorting gives disciplines, who moves, the severity, the structural review and groups (UL-124)', async (assert) => {
    const triage = D.require('analysis/clash-triage');
    const el = (typ, namn, guid, datasetId = 'm') => ({ typ, namn, guid, id: guid.length, datasetId });
    assert.equal(triage.disciplineOf(el('IfcBeam', 'HEA 200', 'b')), 'str');
    assert.equal(triage.disciplineOf(el('IfcWall', 'Vägg', 'w')), 'arc', 'a wall is architecture');
    assert.equal(triage.disciplineOf(el('IfcWall', 'Vägg', 'w'), 'PRJ-STR-01.ifc'), 'str', 'unless its model is the structure\'s');
    assert.equal(triage.disciplineOf(el('IfcWall', 'Vägg', 'w'), 'Kurshus K1'), 'arc', 'K1 is no token');
    assert.equal(triage.disciplineOf(el('IfcPipeSegment', 'Spillvatten 110', 'p')), 'drn');
    assert.equal(triage.disciplineOf(el('IfcPipeSegment', 'Sprinklerrör', 'p')), 'fp');
    assert.equal(triage.disciplineOf(el('IfcPipeSegment', 'Tappvatten', 'p')), 'plu');
    assert.equal(triage.disciplineOf(el('IfcDuctSegment', '', 'd')), 'hvac');
    assert.equal(triage.disciplineOf(el('IfcCableCarrierSegment', '', 'c')), 'ele');
    assert.equal(triage.disciplineOf(el('IfcBuildingElementProxy', 'Ventilationskanal', 'x')), 'hvac', 'a proxy by its name');
    assert.equal(triage.disciplineOf(el('IfcBuildingElementProxy', 'Låda', 'x'), 'Hus E-modell'), 'ele', 'or by its model\'s');
    const duct = el('IfcDuctSegment', 'Kanal', 'duct'); const beam = el('IfcBeam', 'Balk', 'beam'); const wall = el('IfcWall', 'Vägg', 'wall');
    const pipe = el('IfcPipeSegment', 'Tappvatten', 'pipe');
    const result = { clashes: [
      { a: duct, b: wall, kind: 'intersection', depth: 0.01, distance: null, point: [0, 0, 0] },
      { a: duct, b: beam, kind: 'intersection', depth: 0.005, distance: null, point: [0, 0, 0] },
      { a: pipe, b: duct, kind: 'intersection', depth: 0.2, distance: null, point: [0, 0, 0] },
      { a: pipe, b: wall, kind: 'clearance', depth: null, distance: 0.02, point: [0, 0, 0] },
      { a: wall, b: duct, kind: 'contained', depth: 0.05, distance: null, point: [0, 0, 0] },
    ] };
    const sorted = triage.triage(result);
    assert.deepEqual(sorted.map((x) => x.severity), ['minor', 'major', 'critical', 'minor', 'major'], 'the depth, and the beam raised to major');
    assert.deepEqual(sorted.map((x) => x.review), [false, true, false, false, false], 'the beam against a duct is for the structural engineer');
    assert.deepEqual(sorted.map((x) => x.moves), ['a', 'a', 'a', 'a', 'b'], 'the lower rank moves: the duct, and plumbing below ventilation');
    assert.deepEqual(sorted.map((x) => x.groupLabel), ['IfcDuctSegment Kanal', 'IfcDuctSegment Kanal', 'IfcDuctSegment Kanal', 'IfcWall Vägg', 'IfcDuctSegment Kanal'], 'under the element with most clashes');
    assert.deepEqual(triage.counts(sorted), { critical: 1, major: 2, minor: 2 });
    assert.deepEqual(triage.order(result.clashes, sorted), [2, 4, 1, 0, 3], 'critical first, then the deepest');
    const table = clash.tableOf(result);
    const col = (name) => clash.COLUMNS.findIndex((x) => x.name === name);
    assert.equal(col('allvar'), 0, 'the severity first');
    assert.deepEqual(table.rows.map((r) => r[col('allvar')]), ['critical', 'major', 'major', 'minor', 'minor']);
    assert.deepEqual([table.rows[0][col('disciplin_a')], table.rows[0][col('disciplin_b')], table.rows[0][col('flyttas')]], ['plu', 'hvac', 'a']);
    assert.equal(table.rows[2][col('granskas')], true);
    return JSON.stringify(triage.counts(sorted));
  });

  test('clash: cleanup', async () => {
    for (const id of created) { await idb.deleteSetting(validation.PREFIX + id).catch(() => {}); await datasets.remove(id).catch(() => {}); }
    return 'ok';
  });
})();
