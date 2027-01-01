// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the app answers about a point and a ring (P-3172): inside and outside, exactly on each side and corner, in a hole, and for a ring
 * whichever way it runs and whether its first corner is there again at its end. The left and the lower side belong to the ring, the right
 * and the upper do not, so that a point on a side two areas share lies in one of them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const closed = (/** @type {number[][]} */ r) => r.concat([r[0].slice()]); const turned = (/** @type {number[][]} */ r) => r.slice().reverse();
  const SQUARE = [[0, 0], [4, 0], [4, 4], [0, 4]]; const HOLE = [[1, 1], [3, 1], [3, 3], [1, 3]]; const DEEP = [[1.5, 1.5], [2.5, 1.5], [2.5, 2.5], [1.5, 2.5]];
  const ways = (/** @type {number[][]} */ r) => ({ open: r, closed: closed(r), turned: turned(r), 'turned and closed': closed(turned(r)) });
  const AT = /** @type {Array<[string, number[], boolean]>} */ ([
    ['inside', [2, 2], true], ['left of it', [-1, 2], false], ['right of it', [5, 2], false], ['above', [2, 5], false], ['level with a corner', [-1, 4], false],
    ['on the left side', [0, 2], true], ['on the lower side', [2, 0], true], ['on the right side', [4, 2], false], ['on the upper side', [2, 4], false],
    ['the lower left corner', [0, 0], true], ['the lower right corner', [4, 0], false], ['the upper right corner', [4, 4], false], ['the upper left corner', [0, 4], false],
  ]);
  /** The places that ask about one ring, each as (point, ring). @returns {Record<string, (p: number[], ring: number[][]) => boolean>} */
  const one = () => {
    const of = (/** @type {string} */ name, /** @type {string} */ fn) => D.require(name)[fn]; const xy = (/** @type {any} */ fn) => (/** @type {number[]} */ p, /** @type {number[][]} */ r) => fn(p[0], p[1], r);
    return {
      'data/geo': of('data/geo', 'inRing'), 'data/devices': of('data/devices', 'inside'), 'data/flat-copy': of('data/flat-copy', 'inside'), 'viz/model-hatch': of('viz/model-hatch', 'inRing'),
      'data/plan-geometry': xy(of('data/plan-geometry', 'inRing')), 'data/site-model': xy(of('data/site-model', 'inRing')), 'data/setback-lines': of('data/setback-lines', 'inside'), 'ui/bearbeta/build-tools': of('ui/bearbeta/build-tools', 'inside'),
      'data/room-parts': (p, r) => of('data/room-parts', 'inside')([r], p[0], p[1]), 'data/spatial-search': (p, r) => of('data/spatial-search', 'inGeometry')(p, { type: 'Polygon', coordinates: [r] }),
    };
  };

  test('point in ring: every place gives the same answer inside, outside, on each side and at each corner, whichever way the ring runs', (assert) => {
    for (const [name, asks] of Object.entries(one())) for (const [way, ring] of Object.entries(ways(SQUARE))) {
      assert.deepEqual(AT.map(([, p]) => asks(p, ring)), AT.map(([, , is]) => is), `${name}, ${way}: ${AT.map(([what]) => what).join(', ')}`);
    }
    // A slanting side through whole numbers, and a ring too short to hold anything.
    for (const [name, asks] of Object.entries(one())) {
      assert.deepEqual([[1, 1], [2, 2], [1, 2], [2, 1]].map((p) => asks(p, [[0, 0], [4, 0], [4, 4]])), [true, true, false, true], name + ', on a slanting side'); assert.equal(asks([0, 0], [[0, 0], [4, 4]]), false, name + ', two corners');
    }
    return Object.keys(one()).length + ' places';
  });

  test('point in ring: a hole is outside, its left and lower side too; a ring in the hole is inside again where rings are counted, and not where they are holes', (assert) => {
    const at = [[0.5, 2], [2, 2], [1, 2], [3, 2], [2, 1], [2, 3]]; const hole = [true, false, false, true, false, true];
    const rooms = D.require('data/room-parts'); const counted = { 'data/geo': D.require('data/geo').inRings, 'data/room-parts': (/** @type {number[]} */ p, /** @type {any} */ r) => rooms.inside(r, p[0], p[1]) };
    const pg = D.require('data/plan-geometry'); const search = D.require('data/spatial-search');
    const cut = { 'data/plan-geometry': (/** @type {number[]} */ p, /** @type {any} */ r) => pg.inPolygon(p[0], p[1], r), 'data/spatial-search': (/** @type {number[]} */ p, /** @type {any} */ r) => search.inGeometry(p, { type: 'Polygon', coordinates: r }) };
    for (const [list, deep] of /** @type {Array<[Record<string, any>, boolean]>} */ ([[counted, true], [cut, false]])) for (const [name, asks] of Object.entries(list)) {
      for (const h of Object.values(ways(HOLE))) assert.deepEqual(at.map((p) => asks(p, [SQUARE, h])), hole, name);
      assert.equal(asks([2, 2], [SQUARE, HOLE, DEEP]), deep, name + ', three rings');
    }
    assert.equal(D.require('data/geo').inRings([2, 2], []), false, 'no rings');
  });

  test('point in ring: a shaft takes a corner on any side of it, the other places do not', (assert) => {
    const { covers } = D.require('data/shaft');
    for (const ring of Object.values(ways(SQUARE))) assert.equal(covers([[4, 1], [4, 4], [2, 4], [0, 4], [0, 0]], ring), 'all');
    assert.equal(covers([[4, 1], [6, 1], [6, 2]], SQUARE), 'part'); assert.equal(covers([[4.01, 1], [6, 1], [6, 2]], SQUARE), '');
  });
})();
