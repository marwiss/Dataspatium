// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of core 1.118.0 and 1.119.0 (catalogue 1.103.0): a marking drawn anew in place (edit_surface_feature), other sections for what is swept
 * along a line (edit_sections), ground that changes along it (grade_terrain's sections), a wall without its roof's cut and a unit of pressure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => D.ensure(['ai', 'bearbeta', 'step'], () => null);
  const box = (/** @type {number} */ left) => [[-3, -0.05], [left, -0.05], [left, 0], [-3, 0]];
  const LIST = [{ distance: 10, outline: box(3) }, { distance: 40, outline: box(4) }];
  const FACES = [[[0, 0, 0], [3, 0, 0], [3, 0.1, 0], [0, 0.1, 0]]];
  const COURSE = { storey: 'Plan 1', ifc_class: 'IfcCourse', predefined_type: 'PAVEMENT', object_type: null, name: 'Slitlager', at: null, z: null, rotation: null, type: null, stair: null, part_of: null, host: null,
    shape: { profile: 'polygon', x: null, y: null, radius: null, outline: null, depth: null, along: null, alignment: { id: 'Väg 1', from: null, to: null, offset_lateral: null, offset_vertical: null, follow: 'profile', sections: LIST } } };
  const clean = (/** @type {string} */ said) => !/ai\.change|core\.|undefined|NaN|\{/.test(said);

  test('core 1.119.0: other sections and a marking drawn anew as steps, checked and in words, and where the shape begins and ends after them', async (assert) => {
    await ready(); const w = D.require('ai/write-tools'); const cs = w.create('core1119'); const splits = D.require('data/split-along'); assert.ok(w.call(cs, 'create_element', COURSE).ok);
    assert.ok(String(w.call(cs, 'split_along', { id: 'new-1', at: [45] }).error).includes('from 10 to 40 m'), 'the sections say how far it goes');
    const further = [LIST[0], { distance: 55, outline: box(5) }]; const out = w.call(cs, 'edit_sections', { id: 'new-1', sections: further }); assert.ok(out.ok, out.error || ''); assert.deepEqual([cs.ops[1], out.ref], [{ tool: 'edit_sections', id: 'new-1', sections: further }, undefined]);
    assert.deepEqual(Array.from(splits.after(cs.ops, new Map())), [['new-1', { line: 'Väg 1', from: 10, to: 55 }]]); const said = w.describe(cs.ops[1]); assert.ok(clean(said) && said.includes('55'), said);
    assert.ok(w.call(cs, 'create_surface_feature', { name: 'Linje', element: 'new-1', kind: 'LINEMARKING', faces: FACES, length: 3, object_type: null, description: null }).ok); assert.ok(w.call(cs, 'edit_surface_feature', { id: 'new-2', faces: FACES, length: null, name: null, description: '' }).ok);
    assert.deepEqual(cs.ops[3], { tool: 'edit_surface_feature', id: 'new-2', faces: FACES, length: null, name: null, description: '' }); assert.ok(clean(w.describe(cs.ops[3])), w.describe(cs.ops[3])); assert.ok(w.call(cs, 'create_pavement', { ids: ['new-1'], name: 'Beläggning', kind: null, object_type: null, description: null }).ok);
    for (const [tool, args, words] of /** @type {[string, any, string][]} */ ([['edit_sections', { id: null, sections: LIST }, 'id is required'], ['edit_sections', { id: 'new-2', sections: [LIST[0]] }, '2 to 500'], ['edit_sections', { id: 7, sections: [LIST[1], LIST[0]] }, 'at least 0.01 m'], ['edit_sections', { id: 'new-3', sections: LIST }, 'each of its courses'],
      ['edit_surface_feature', { id: 'new-1', faces: FACES }, 'not a surface feature'], ['edit_surface_feature', { id: 7, faces: [] }, 'faces is a list'], ['edit_surface_feature', { id: 7, faces: [[[0, 0], [1, 0], [1, 1]]] }, 'must have corners'], ['edit_surface_feature', { id: 7, faces: FACES, length: -1 }, 'more than 0 m']])) {
      const error = String(w.call(cs, tool, args).error); assert.ok(error.includes(words), `${words}: ${error}`);
    }
    assert.equal(cs.ops.length, 5, 'nothing refused was added'); return 'ok';
  }, 60000);

  test('core 1.119.0: the ground formed after sections that change, a wall let go of its roof\'s cut, and a unit of pressure', async (assert) => {
    await ready(); const w = D.require('ai/write-tools'); const cs = w.create('core1119b'); const at = (/** @type {number} */ distance, /** @type {number} */ left) => ({ distance, outline: [[-4, -0.6], [0, -0.6], [left, -0.6]] });
    const grade = (/** @type {any} */ more) => w.call(cs, 'grade_terrain', Object.assign({ id: 7, alignment: 'Väg 1', path: null, from: null, to: null, section: null, sections: null, slope: 0.5, earthworks: null }, more));
    assert.ok(grade({ sections: [at(0, 4), at(40, 6)] }).ok); assert.deepEqual([cs.ops[0].section, cs.ops[0].sections, cs.ops[0].from], [undefined, [at(0, 4), at(40, 6)], undefined]); const said = w.describe(cs.ops[0]); assert.ok(clean(said) && said.includes('8–10'), said);
    assert.ok(grade({ section: at(0, 4).outline }).ok); assert.equal(cs.ops[1].sections, undefined); assert.ok(clean(w.describe(cs.ops[1])) && !w.describe(cs.ops[1]).includes('–'));
    for (const [more, words] of /** @type {[any, string][]} */ ([[{}, 'give one of section'], [{ section: at(0, 4).outline, sections: [at(0, 4), at(40, 4)] }, 'give one of section'], [{ sections: [at(0, 4), at(40, 4)], to: 30 }, 'leave from and to null'], [{ sections: [at(0, 4)] }, '2 to 500'], [{ sections: [at(0, 4), { distance: 40, outline: [[-4, 0], [4, 0]] }] }, 'as many'], [{ sections: [at(0, 4), at(40, 0)] }, 'one height at each place']])) { const error = String(grade(more).error); assert.ok(error.includes(words), `${words}: ${error}`); }
    const wall = w.call(cs, 'edit_element', { id: 12, uncut: true }); assert.ok(wall.ok, wall.error || ''); assert.deepEqual(cs.ops[2], { tool: 'edit_element', id: 12, uncut: true }); assert.ok(clean(w.describe(cs.ops[2])), w.describe(cs.ops[2]));
    assert.ok(w.call(cs, 'set_units', { length: null, area: null, volume: null, angle: null, pressure: 'kPa', currency: null, convert: null }).ok); assert.ok(clean(w.describe(cs.ops[3])) && w.describe(cs.ops[3]).includes('kPa')); assert.ok(String(w.call(cs, 'set_units', { pressure: 'bar' }).error).includes('kPa'));
    return 'ok';
  }, 60000);

  test('core 1.119.0: what the core refuses and tells of them is said in the app\'s words', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const { wordsOf, noteOf } = D.require('ai/core-words'); const e = "IfcCourse #7 'Slitlager'"; const num = (/** @type {number} */ v) => D.require('ui/i18n').formatNumber(v);
    assert.equal(wordsOf(`${e} is not swept along an alignment, as create_element with shape.alignment draws it, so it has no sections to change; give the sections of each of its parts by itself`), t('core.err.sections.form', { element: e }));
    assert.equal(wordsOf(`opening #9 'Brunn' in ${e} lies from 74.50 to 75.50 m along the line, and the sections go from 0 to 70 m; take it away or move it first`), t('core.err.sections.opening', { id: '9', element: e, from: '0', to: '70' }));
    assert.equal(wordsOf(`${e} has other representations than its body, which would no longer go with it, so its shape cannot be replaced`), t('core.err.body.other', { element: e }));
    assert.equal(wordsOf(`id must name a surface feature (IfcSurfaceFeature), as create_surface_feature makes one, not ${e}`), t('core.err.feature.other', { element: e }));
    assert.equal(noteOf(`2 markings on ${e} lie where they lay before; draw them anew with edit_surface_feature`), t('core.note.sections.markings', { n: '2', element: e }));
    assert.equal(noteOf(`${e} was drawn anew with an area of 2.5 m²`), t('core.note.feature.drawn', { element: e, area: num(2.5) }));
    assert.equal(noteOf("the roof's cut was taken off wall #12, so it no longer follows roof #40; extend it to the roof again with extend_walls"), t('core.note.cut.off', { wall: '12', roof: '40' }));
    return 'ok';
  }, 60000);

  test('core 1.119.0 with Python: a course gets wider sections and a marking another place, both with their GlobalIds, and as they were when undone', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); await D.ensure(['engines', 'model-new', 'draw', 'import'], () => null); await D.require('data/python-bridge').bridge.start(); const { text } = D.require('tests/fixtures/pavement-fixture'); const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const w = D.require('ai/write-tools');
    const ds = await D.require('io/import').run(new File([text], 'vag.ifc'), { format: 'model' }, null, 'Väg att rita om'); const rows = async (/** @type {string} */ sql) => { const { engine } = await datasets.ensureOpen(ds.id); const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
    const apply = async (/** @type {any[]} */ steps) => { const cs = w.create('omrita'); for (const [tool, args] of steps) { const out = w.call(cs, tool, args); assert.ok(out.ok, out.error || ''); } await recipes.apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id }); };
    const guids = () => rows("select typ, guid from data where typ in ('IfcCourse', 'IfcSurfaceFeature') order by id"); const volume = async () => Number((await rows("select varde from _quantities where namn = 'GrossVolume' and id = 113"))[0][0]);
    try {
      await apply([['create_surface_feature', { name: 'Linje', element: 113, kind: 'LINEMARKING', faces: FACES, length: 3, object_type: null, description: null }]]); const [had, was] = [await guids(), await volume()]; const id = Number((await rows("select id from data where typ = 'IfcSurfaceFeature'"))[0][0]);
      await apply([['edit_sections', { id: 113, sections: [{ distance: 0, outline: box(3) }, { distance: 50, outline: box(5) }] }], ['edit_surface_feature', { id, faces: [[[0, 1, 0], [6, 1, 0], [6, 1.1, 0], [0, 1.1, 0]]], length: 6, name: null, description: null }]]);
      assert.deepEqual(await guids(), had); assert.ok(Math.abs(await volume() - 0.05 * 7 * 50) < 0.01, `${await volume()}`); assert.equal(Number((await rows(`select varde from _quantities where namn = 'Length' and id = ${id}`))[0][0]), 6);
      await recipes.undo(ds.id); assert.ok(Math.abs(await volume() - was) < 1e-6); assert.deepEqual(await guids(), had);
    } finally { await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 400000);
})();
