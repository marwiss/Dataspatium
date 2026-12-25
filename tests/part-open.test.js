// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a part of a large model opened (P-975, ui/bearbeta/part-open): both engines leave out the elements not wanted, and the 3D view
 * draws the storeys and classes chosen, says so, and draws all of it again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const f = D.require('tests/strip-fixture');

  test('part of a model: every engine makes the elements left in and none of the others, in one worker or two', async (assert) => {
    const ifc = await D.ensure(['draw'], () => D.require('engines/ifc')); const bytes = new TextEncoder().encode(D.require('tests/fixtures/drawing-house').ifcText({}));
    const idsOf = (/** @type {any} */ m) => m.stats.map((/** @type {any[]} */ r) => Number(r[0])).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b);
    try {
      for (const engine of ifc.ENGINES) {
        const all = idsOf(await ifc.meshes(bytes, { engine })); const leave = all.filter((/** @type {number} */ _id, /** @type {number} */ i) => i % 2); const left = all.filter((/** @type {number} */ id) => !leave.includes(id)); assert.ok(leave.length && left.length);
        assert.deepEqual(idsOf(await ifc.meshes(bytes, { engine, leave })), left, engine);
        if (engine === 'ifclite') assert.deepEqual(idsOf(await ifc.meshes(bytes, { engine, leave, workers: 2 })), left, 'two workers');
      }
    } finally { ifc.release(); }
    return 'ok';
  }, 180000);

  test('part of a model: IfcOpenShell\'s triangles without the elements left out (G347)', async (assert) => {
    const draw = await D.ensure(['draw'], () => D.require('viz/model-draw'));
    const pack = (/** @type {any[]} */ list, /** @type {number[]} */ failed) => {
      const text = new TextEncoder().encode(JSON.stringify({ elements: list.map((x) => [x.id, x.v.length / 3, [[x.k.length, 1, 1, 1, 1]]]), failed })); const at = Math.ceil((4 + text.length) / 8) * 8;
      const v = new Uint8Array(new Float64Array(list.flatMap((x) => x.v)).buffer); const k = new Uint8Array(new Uint32Array(list.flatMap((x) => x.k)).buffer);
      const out = new Uint8Array(at + v.length + k.length); new DataView(out.buffer).setUint32(0, text.length, true); out.set(text, 4); out.set(v, at); out.set(k, at + v.length); return out;
    };
    const tri = (/** @type {number} */ id, /** @type {number} */ n) => ({ id, v: [n, 0, 0, n + 1, 0, 0, n, 1, 0], k: [0, 1, 2] });
    const [a, b, c] = [tri(7, 1), tri(1234, 2), tri(9, 3)];
    assert.deepEqual(Array.from(draw.leftOut(pack([a, b, c], [5, 6]), [1234, 6])), Array.from(pack([a, c], [5])));
    const same = pack([a], []); assert.ok(draw.leftOut(same, null) === same && draw.leftOut(same, []) === same);
    return 'ok';
  });

  test('part of a model: the storeys and classes chosen are drawn, the view says that it is a part, and Öppna hela draws the rest', async (assert) => {
    const { t, formatNumber } = D.require('ui/i18n'); const part = await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/part-open'));
    const counts = [{ vaning: 'B', typ: 'IfcWall', n: 4 }, { vaning: 'A', typ: 'IfcDoor', n: 1 }, { vaning: '', typ: 'IfcWall', n: 2 }];
    assert.deepEqual([part.sums(counts, 'vaning', ['A', 'B']).map((/** @type {any} */ x) => x.name), part.sums(counts, 'typ').map((/** @type {any} */ x) => [x.name, x.n]), part.inOf(counts, { storeys: ['B'], classes: ['IfcDoor'] })], [['A', 'B', ''], [['IfcWall', 6], ['IfcDoor', 1]], 2]);
    const datasets = D.require('data/datasets'); const draw = D.require('viz/model-draw');
    await f.open('costs5d', async ({ q }) => {
      const ds = (await datasets.list()).find((/** @type {any} */ d) => d.name === 'Listhus'); const press = (/** @type {any} */ el) => (el.querySelector('button') || el).click();
      try {
        assert.equal(await part.leftOut(ds), null); const whole = await draw.meshesOf(ds.id); const read = await part.countsOf(ds.id); const storeys = part.sums(read, 'vaning').map((/** @type {any} */ x) => x.name).filter(Boolean); assert.ok(storeys.length > 1, storeys.join());
        // Asked from the inspector, with one storey taken out.
        press(await f.waitFor(() => q('[data-model-part-open]'), 20000, 'the button')); const box = await f.waitFor(() => document.querySelector(`[data-part-kind="storeys"] [data-part-choice="${storeys[0]}"]`), 10000, 'the dialog'); /** @type {any} */ (box).click();
        const all = read.reduce((/** @type {number} */ n, /** @type {any} */ x) => n + x.n, 0);
        assert.equal(/** @type {any} */ (document.querySelector('[data-part-count]')).textContent, t('partopen.count', { n: formatNumber(part.inOf(read, { storeys: [storeys[0]], classes: [] })), all: formatNumber(all) }));
        const dialog = /** @type {any} */ (/** @type {any} */ (box).closest('dialog, [role="dialog"], dm-dialog')); const open = () => press(Array.from(dialog.querySelectorAll('dm-button')).find((x) => (x.textContent || '').trim() === t('partopen.open') || x.getAttribute('label') === t('partopen.open')));
        // None of the classes: an empty view is not opened, the dialog says what is missing.
        const said = dialog.querySelector('.dm-error'); assert.ok(said.hidden); press(dialog.querySelector('[data-part-kind="classes"] [data-part-none]')); open(); await new Promise((r) => setTimeout(r, 100)); assert.ok(dialog.isConnected && !said.hidden && !q('[data-model-part]'), 'nothing chosen is refused');
        press(dialog.querySelector('[data-part-kind="classes"] [data-part-all]')); assert.ok(said.hidden); open();
        const note = /** @type {any} */ (await f.waitFor(() => q('[data-model-part]'), 60000, 'the view that says it is a part')); const left = await part.leftOut(ds); assert.equal(note.dataset.modelPart, String(left.ids.length));
        const meshes = await draw.meshesOf(ds.id, { left }); assert.ok(meshes.stats.size && meshes.stats.size < whole.stats.size && left.ids.every((/** @type {number} */ id) => !meshes.stats.has(id)), `${meshes.stats.size} of ${whole.stats.size}`);
        assert.equal((await draw.meshesOf(ds.id)).stats.size, whole.stats.size, 'all else counts on the whole model');
        press(note.querySelector('[data-model-part-whole]')); await f.waitFor(() => !q('[data-model-part]') && q('canvas'), 60000, 'all of it again'); assert.equal(await part.leftOut(ds), null);
      } finally { part.whole(ds.id); }
    });
    return 'ok';
  }, 180000);
})();
