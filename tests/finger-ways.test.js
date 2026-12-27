// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a finger can do that took a mouse or a key before (F879 a), at the page's own width: 390, 768 and 1 200 px with a touch screen on GitHub ([touch]).
 * Every finger here is a made one: no real touch screen has been tried.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fingers = D.require('tests/fingers'); const { wait, waitFor, tap } = fingers;

  test('Markera flera on the plan: every tap adds a wall or takes it away, the button says it is on, and a wall\'s end is no handle meanwhile (F879 a, G3)', async (assert) => {
    const a = await fingers.rita('Flera i planen');
    try {
      await a.plan(); const many = () => a.q('.dm-toolrow [data-view-tool="selectMany"]'); assert.ok(many(), 'the plan has Markera flera'); assert.equal(many().getAttribute('pressed'), 'false');
      const said = () => Array.from(a.view().marked()).map(Number).sort((x, y) => x - y); await tap(a.at([4, 0.1])); await waitFor(() => said().length === 1, 5000, 'a wall chosen'); const first = said()[0];
      many().querySelector('button').click(); await waitFor(() => many().getAttribute('pressed') === 'true', 3000, 'Markera flera on'); await wait(300);
      // Another wall, at a part of it where it is what lies on top.
      const v = a.view(); let other = 0; let there = [0, 0];
      for (const id of v.drawnIds().map(Number)) if (!other && id !== first && /^IfcWall/i.test(v.typeOf(id) || '') && v.axisOf(id)) for (const k of [0.5, 0.3, 0.7]) { const [p, q] = v.axisOf(id); const at = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; const px = v.pixelOf(at); if (!other && Number(v.pickAt(px[0], px[1])) === id && a.planEl().contains(fingers.under(a.at(at)))) { other = id; there = at; } }
      assert.ok(other, 'another wall to tap');
      await tap(a.at(there)); await waitFor(() => said().length === 2, 5000, 'two walls'); assert.deepEqual(said(), [first, other].sort((x, y) => x - y));
      await tap(a.at(there)); await waitFor(() => said().length === 1, 5000, 'the second taken away'); assert.deepEqual(said(), [first]);
      await tap(a.at(v.axisOf(first)[0])); await wait(300); assert.equal(a.q('[data-near-row="tool"]'), null, 'its end is not taken in the hand'); assert.equal(a.steps(), 0);
    } finally { await a.close(); }
  }, 180000);

  // Whether a real finger drawn down loads the page anew cannot be tried here: a made press never reaches the browser's own gesture. What is tried is what tells it not to.
  test('a finger drawn down never loads the page anew: the page says so, and its panels scroll and are pinched as before (F879 a, G4)', (assert) => {
    for (const el of [document.documentElement, document.body]) assert.equal(getComputedStyle(el).overscrollBehaviorY, 'contain', el.tagName);
    assert.equal(getComputedStyle(document.documentElement).overscrollBehaviorX, 'auto', 'the way back with a swipe from the side is the browser\'s');
    assert.equal(getComputedStyle(document.documentElement).touchAction, 'manipulation', 'two fingers still zoom the panels');
    const box = document.createElement('div'); box.style.cssText = 'position:fixed; inset:0 auto auto 0; width:200px; height:100px; overflow:auto;'; box.innerHTML = '<div style="height:400px"></div>'; document.body.appendChild(box);
    try { box.scrollTop = 120; assert.equal(box.scrollTop, 120); assert.equal(getComputedStyle(box).overscrollBehaviorY, 'auto', 'a panel is as it was'); } finally { box.remove(); }
  });
})();
