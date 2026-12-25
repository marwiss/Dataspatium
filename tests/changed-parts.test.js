// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for data/changed-parts (P-2310): of two versions only the products that a changed record leads to have their place and shape
 * reckoned, and the comparison is the very one that all of them give, for models of several kinds with rows changed one by one.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ifcStep = D.require('data/ifc-step');
  const bytes = (/** @type {string} */ text) => new TextEncoder().encode(text);

  /** What is told of the products that differ, from all of them or from those reckoned: {guid: [mark here, mark there, place here, place there]}. @param {any} got */
  function told(got) {
    const out = {};
    for (const guid of new Set([got.here.marks, got.there.marks, got.here.places, got.there.places].flatMap((x) => Object.keys(x)))) {
      const row = [got.here.marks[guid], got.there.marks[guid], got.here.places[guid], got.there.places[guid]].map((x) => (x === undefined ? null : x));
      if (row[0] !== row[1] || JSON.stringify(row[2]) !== JSON.stringify(row[3])) out[guid] = row;
    }
    return out;
  }
  const KINDS = {
    'two storeys with rooms': () => D.require('tests/fixtures/ifc').ifcText({ walls: 4, spaces: true }),
    'a drawn house with openings': () => D.require('tests/fixtures/drawing-house').ifcText(),
    'stairs of many forms': () => D.require('tests/fixtures/stair-breps').house().text,
    'a steel hall': () => D.require('tests/fixtures/framed-hall').hall().text,
    'a course\'s mitred walls': () => D.require('tests/fixtures/mitred-course').text(),
  };
  /** Another writing of one record: its last number another, or nothing for a record that has none. @param {string} row */
  function other(row) {
    const at = Array.from(row.matchAll(/'(?:[^']|'')*'|#\d+|(-?\d+\.\d*(?:E-?\d+)?)/g)).filter((m) => m[1] !== undefined).pop();
    if (!at || at.index === undefined) return null;
    return row.slice(0, at.index) + String(Number(at[0]) * 1.5 + 0.25).replace(/^(-?\d+)$/, '$1.').replace('e', 'E') + row.slice(at.index + at[0].length);
  }

  for (const [kind, textOf] of Object.entries(KINDS)) test('changed parts: ' + kind + ', a record at a time, the same as from every product', async (assert) => {
    const text = textOf(); const rows = text.split('\n'); const here = bytes(text); let some = 0; let fewer = 0; let tried = 0; const all = Object.keys((await ifcStep.shapesOfTwo(here, here, true)).here.places).length;
    const can = rows.map((r, i) => i).filter((i) => /^#\d+\s*=/.test(rows[i]) && !/IFC(SIUNIT|MEASUREWITHUNIT|OWNERHISTORY)/.test(rows[i]) && other(rows[i])); const step = Math.max(1, Math.floor(can.length / 40));
    for (let i = 0; i < can.length; i += step) {
      const now = rows.slice(); now[can[i]] = /** @type {string} */ (other(rows[can[i]])); const there = bytes(now.join('\n')); tried++;
      const few = await ifcStep.shapesOfTwo(here, there); const whole = await ifcStep.shapesOfTwo(here, there, true);
      assert.equal(few.whole, false); assert.equal(whole.whole, true); assert.deepEqual(told(few), told(whole), now[can[i]]);
      if (Object.keys(told(whole)).length) some++; if (Object.keys(few.here.places).length < all) fewer++;
    }
    assert.ok(some > tried / 5 && fewer > tried / 5, `${tried} tried, ${some} with a difference, ${fewer} with fewer than ${all} reckoned`);
    return `${tried} tried, ${some} with a difference, ${fewer} with fewer than all ${all} products reckoned`;
  }, 60000);

  test('changed parts: a product taken out, a new one, a relationship let go, another unit and a new export', async (assert) => {
    const text = KINDS['a drawn house with openings'](); const here = bytes(text);
    const both = async (/** @type {string} */ now, /** @type {string} */ what) => {
      assert.ok(now !== text, what); const there = bytes(now); const few = await ifcStep.shapesOfTwo(here, there); const whole = await ifcStep.shapesOfTwo(here, there, true); assert.deepEqual(told(few), told(whole), what);
      const back = await ifcStep.shapesOfTwo(there, here); assert.deepEqual(told(back), told(await ifcStep.shapesOfTwo(there, here, true)), what + ', the other way'); return few;
    };
    const gone = /^#\d+\s*=\s*IFCRELVOIDSELEMENT\(.*\n/m; const wall = /** @type {RegExpExecArray} */ (/^#(\d+)(\s*=\s*IFCWALL\w*\()'([^']{22})'(.*)\n/m.exec(text)); const last = Math.max(...Array.from(text.matchAll(/^#(\d+)/gm), (m) => Number(m[1])));
    assert.equal((await both(text.replace(gone, ''), 'an opening no longer cut')).whole, false);
    assert.equal((await both(text.replace(wall[0], wall[0] + `#${last + 1}${wall[2]}'0Endnyvaggmedegenplats'${wall[4]}\n`), 'a wall more')).whole, false);
    assert.equal((await both(text.replace(/IFCSIUNIT\(\*,\.LENGTHUNIT\.,[^,]*,/, 'IFCSIUNIT(*,.LENGTHUNIT.,.DECI.,'), 'another unit')).whole, true);
    assert.equal((await both(text.replace(/#(\d+)/g, (_m, n) => '#' + (Number(n) + 7)), 'new ids')).whole, true);
    return 'ok';
  }, 60000);
})();
