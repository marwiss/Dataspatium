// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the ready sizes of steel sections (P-77, data/steel-sections, ui/bearbeta/ready-sizes): the tables, the profile the core
 * takes, every size accepted by the write tools, and Ny typ with one.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  test('steel sections: the tables, their sizes and the profile in metres (P-77)', async (assert) => {
    const steel = await D.ensure(['bearbeta'], () => D.require('data/steel-sections'));
    const n = Object.fromEntries(steel.SERIES.map((s) => [s, [...steel.sections().values()].filter((x) => x.series === s).length]));
    assert.deepEqual(n, { IPE: 18, HEA: 24, HEB: 24, UPE: 14, L: 81, VKR: 739, KKR: 423 }, 'as many as the source has');
    assert.deepEqual(steel.profileOf('IPE 200'), { profile: 'i', x: 0.1, y: 0.2, radius: null, wall: 0.0056, flange: 0.0085, fillet: 0.012, section: 'IPE 200' });
    assert.deepEqual(steel.profileOf('HEA 200'), { profile: 'i', x: 0.2, y: 0.19, radius: null, wall: 0.0065, flange: 0.01, fillet: 0.018, section: 'HEA 200' });
    assert.deepEqual(steel.profileOf('UPE 200'), { profile: 'u', x: 0.08, y: 0.2, radius: null, wall: 0.006, flange: 0.011, fillet: 0.013, section: 'UPE 200' });
    assert.deepEqual(steel.profileOf('L 100x50x8'), { profile: 'l', x: 0.05, y: 0.1, radius: null, wall: 0.008, flange: null, fillet: 0.008, section: 'L 100x50x8' });
    assert.deepEqual(steel.profileOf('VKR 120x80x6.3'), { profile: 'rectangle_hollow', x: 0.08, y: 0.12, radius: null, wall: 0.0063, flange: null, fillet: 0.0063, section: 'VKR 120x80x6.3', outer_fillet: 0.00945 });
    assert.deepEqual(['KKR 100x100x5', 'KKR 200x200x8', 'KKR 200x200x12.5'].map((n) => { const p = steel.profileOf(n); return p && [p.outer_fillet, p.fillet]; }), [[0.01, 0.005], [0.02, 0.012], [0.0375, 0.025]], 'a cold formed tube by its thickness');
    assert.equal(steel.profileOf('IPE 201'), null);
    assert.ok(steel.thicknessesOf('KKR', '100x100').includes('5') && !steel.thicknessesOf('IPE', '200').length);
    // The area of a VKR 100x100x5 is 18.7 cm² in the makers' tables, which its two radii give; with square corners it is 19.0.
    const tube = /** @type {any} */ (steel.profileOf('VKR 100x100x5')); const area = tube.x * tube.y - (tube.x - 2 * tube.wall) * (tube.y - 2 * tube.wall) - (4 - Math.PI) * (tube.outer_fillet ** 2 - tube.fillet ** 2);
    assert.ok(Math.abs(area * 1e6 - 1873) < 1, 'the area with its corners: ' + area);
    return 'ok';
  });

  test('steel sections: every size is one the write tools take, and Ny typ makes a type of one (P-77)', async (assert) => {
    await D.ensure(['ai']);
    const steel = D.require('data/steel-sections'); const writeTools = D.require('ai/write-tools');
    const cs = writeTools.create('steel'); const refused = [];
    // One of each size, the thinnest and the thickest of a tube or an angle, within what a change set holds.
    const names = steel.SERIES.flatMap((s) => steel.sizesOf(s).flatMap((size) => { const th = steel.thicknessesOf(s, size); return th.length ? [...new Set([th[0], th[th.length - 1]])].map((x) => steel.nameOf(s, size, x)) : [steel.nameOf(s, size)]; }));
    for (const name of names) {
      cs.ops.length = 0;
      const out = writeTools.call(cs, 'define_type', { kind: 'column', name, layers: null, predefined_type: null, material: null, material_category: null, profile: steel.profileOf(name) });
      if (!out || out.error) refused.push(name + ': ' + (out && out.error));
    }
    assert.deepEqual(refused, []);
    const own = writeTools.create('typer'); const made = [];
    const form = D.require('ui/bearbeta/type-maker').create({ kind: () => 'beam', datasetId: () => null, ops: () => own.ops, onMade: () => {}, add: (name, args) => { const out = writeTools.call(own, name, args); if (!out.error) made.push(args); return out; } });
    document.body.appendChild(form.el);
    try {
      const q = (sel) => /** @type {any} */ (form.el.querySelector(sel));
      const set = (key, v) => { const el = q(`[data-ready-sizes="${key}"]`); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      assert.ok(q('[data-type-maker-profile]') && q('[data-ready-sizes="series"]').getAttribute('title'), 'own sizes first');
      set('series', 'VKR');
      assert.ok(!q('[data-type-maker-profile]') && !q('[data-type-maker-corner]'), 'a ready size has its own corners');
      set('size', '120x80'); assert.equal(q('[data-ready-sizes="thickness"]').value, '5', 'the thickness stays');
      set('thickness', '6.3');
      assert.equal(q('[data-type-maker-name]').value, 'VKR 120x80x6.3', 'the type is named by its size');
      q('[data-type-maker-make]').click();
      assert.deepEqual(made.map((a) => [a.kind, a.name, a.profile]), [['beam', 'VKR 120x80x6.3', steel.profileOf('VKR 120x80x6.3')]]);
      set('series', '');
      assert.ok(q('[data-type-maker-profile]'), 'own sizes again');
      // Own sizes with the corners given, which a rectangle does not have.
      const profile = q('[data-type-maker-profile]'); profile.value = 'rectangle_hollow'; profile.dispatchEvent(new Event('change', { bubbles: true }));
      assert.deepEqual([...form.el.querySelectorAll('[data-type-maker-corner]')].map((x) => x.getAttribute('data-type-maker-corner')), ['fillet', 'outer_fillet']);
      for (const [key, v] of [['fillet', '0,01'], ['outer_fillet', '0,015']]) { const f = q(`[data-type-maker-corner="${key}"]`); f.value = v; f.dispatchEvent(new Event('change', { bubbles: true })); }
      const name = q('[data-type-maker-name]'); name.value = 'Eget rör'; name.dispatchEvent(new Event('change', { bubbles: true }));
      q('[data-type-maker-make]').click();
      assert.deepEqual([made[1].profile.fillet, made[1].profile.outer_fillet], [0.01, 0.015]);
    } finally { form.el.remove(); }
    return 'ok';
  }, 60000);
})();
