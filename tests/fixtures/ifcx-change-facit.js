// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What becomes of a change sent to a layer of an IFC5 model (P-854): the cases every part that takes in the form
 * `dataregium-ifcx-change/1` is to answer alike, as plain data. All start from the same two layers, `hus` under `brand` (versions 1 and
 * 2). A step sends a change: `base` is the number of the version it is made from, `data` and `withdraw` are the form's, `repeat` sends
 * the text of an earlier step again, `chain` a wrong sum. `expect` is what the answer holds: the version and whether it was `merged`,
 * or the code and the conflicts, each `[reason, path, part, name, base, theirs, ours, version]`. `after` is what the graph then says, by path
 * and attribute (null: nothing), `parents` whose child an object is. `field` is where in the JSON a wrong form is wrong, `more` adds
 * members to the change, and `data` as a text stands in it letter for letter. STATUS is what a server answers with each code.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const FIRE = 'bsi::ifc::prop::FireRating'; const NAME = 'bsi::ifc::prop::Name';
  const v = (value) => ({ value }); const DELETED = { deleted: true }; const MISSING = { missing: true }; const WITHDRAWN = { withdrawn: true };
  const say = (path, attributes, children) => Object.assign({ path }, attributes ? { attributes } : {}, children ? { children } : {});
  /** How deep objects and lists may nest, the change itself being the first. */
  const DEPTH = 32;
  const LAYERS = [
    { id: 'hus', data: [
      say('projekt', { [NAME]: 'Huset' }, { Plan1: 'plan1', Plan2: 'plan2' }), say('plan1', null, { A: 'vagg-a', B: 'vagg-b' }), say('plan2'),
      say('vagg-a', { [FIRE]: 'EI30', ljud: 40 }, { Fonster: 'fonster' }), say('vagg-b', { [FIRE]: 'EI30' }), say('fonster', { bredd: 1200 }), say('dorr', { bredd: 900 }),
    ] },
    { id: 'brand', data: [say('vagg-b', { [FIRE]: 'EI60' })] },
  ];
  const CASES = [
    { name: 'a change from the newest version', steps: [{ layer: 'hus', base: 2, data: [say('vagg-a', { [FIRE]: 'EI90' })], expect: { version: 3, merged: false } }], after: { 'vagg-a': { [FIRE]: 'EI90', ljud: 40 } } },
    { name: 'an older base and other attributes', steps: [
      { layer: 'hus', base: 2, data: [say('vagg-a', { [FIRE]: 'EI90' })], expect: { version: 3, merged: false } },
      { layer: 'hus', base: 2, data: [say('vagg-a', { ljud: 44 })], expect: { version: 4, merged: true } }], after: { 'vagg-a': { [FIRE]: 'EI90', ljud: 44 } } },
    { name: 'the same attribute, another value', steps: [
      { layer: 'hus', base: 2, data: [say('vagg-a', { [FIRE]: 'EI90' })], expect: { version: 3, merged: false } },
      { layer: 'hus', base: 2, data: [say('vagg-a', { [FIRE]: 'EI60' })], expect: { code: 'version_conflict', conflicts: [['value', 'vagg-a', 'attributes', FIRE, v('EI30'), v('EI90'), v('EI60'), 3]] } }], after: { 'vagg-a': { [FIRE]: 'EI90' } } },
    { name: 'the same attribute, the same value', steps: [
      { layer: 'hus', base: 2, data: [say('vagg-a', { [FIRE]: 'EI90' })], expect: { version: 3, merged: false } },
      { layer: 'hus', base: 2, data: [say('vagg-a', { [FIRE]: 'EI90' })], time: '2026-12-23T10:03:00Z', expect: { version: 4, merged: true } }], after: { 'vagg-a': { [FIRE]: 'EI90' } } },
    { name: 'changed there and back again is no conflict', steps: [
      { layer: 'hus', base: 2, data: [say('vagg-a', { [FIRE]: 'EI90' })], expect: { version: 3, merged: false } },
      { layer: 'hus', base: 3, data: [say('vagg-a', { [FIRE]: 'EI30' })], expect: { version: 4, merged: false } },
      { layer: 'hus', base: 2, data: [say('vagg-a', { [FIRE]: 'EI60' })], expect: { version: 5, merged: true } }], after: { 'vagg-a': { [FIRE]: 'EI60' } } },
    { name: 'a change of an object another has taken away', steps: [
      { layer: 'hus', base: 2, data: [say('plan1', null, { A: null })], expect: { version: 3, merged: false } },
      { layer: 'hus', base: 2, data: [say('fonster', { bredd: 1000 })], expect: { code: 'version_conflict', conflicts: [['deleted', 'fonster', 'attributes', 'bredd', v(1200), DELETED, v(1000), 3]] } }], parents: { 'vagg-a': [] } },
    { name: 'taking away an object another has changed', steps: [
      { layer: 'hus', base: 2, data: [say('fonster', { bredd: 1000 })], expect: { version: 3, merged: false } },
      { layer: 'hus', base: 2, data: [say('plan1', null, { A: null })], expect: { code: 'version_conflict', conflicts: [['deleted', 'fonster', 'attributes', 'bredd', v(1200), v(1000), DELETED, 3]] } }], parents: { 'vagg-a': ['plan1'] } },
    { name: 'an attribute taken away and changed', steps: [
      { layer: 'hus', base: 2, data: [say('vagg-a', { ljud: null })], expect: { version: 3, merged: false } },
      { layer: 'hus', base: 2, data: [say('vagg-a', { ljud: 44 })], expect: { code: 'version_conflict', conflicts: [['deleted', 'vagg-a', 'attributes', 'ljud', v(40), DELETED, v(44), 3]] } }], after: { 'vagg-a': { ljud: null } } },
    { name: 'moved to another parent', steps: [{ layer: 'hus', base: 2, data: [say('plan1', null, { A: null }), say('plan2', null, { A: 'vagg-a' })], expect: { version: 3, merged: false } }], parents: { 'vagg-a': ['plan2'] } },
    { name: 'two parents in one change', steps: [{ layer: 'hus', base: 2, data: [say('plan2', null, { A: 'vagg-a' })], expect: { code: 'tree' } }], parents: { 'vagg-a': ['plan1'] } },
    { name: 'moved by two to different parents', steps: [
      { layer: 'hus', base: 2, data: [say('plan1', null, { A: null }), say('plan2', null, { A: 'vagg-a' })], expect: { version: 3, merged: false } },
      { layer: 'hus', base: 2, data: [say('plan1', null, { A: null }), say('vagg-b', null, { A: 'vagg-a' })], expect: { code: 'version_conflict', conflicts: [['parent', 'vagg-a', 'children', '', v('plan1'), v('plan2'), v('vagg-b'), 3]] } }], parents: { 'vagg-a': ['plan2'] } },
    { name: 'two moves that together make a ring', steps: [
      { layer: 'hus', base: 2, data: [say('plan1', null, { A: null }), say('vagg-b', null, { A: 'vagg-a' })], expect: { version: 3, merged: false } },
      { layer: 'hus', base: 2, data: [say('plan1', null, { B: null }), say('vagg-a', null, { B: 'vagg-b' })], expect: { code: 'version_conflict', conflicts: [['tree', 'vagg-b', 'children', '', v('plan1'), MISSING, v('vagg-a'), 3]] } }], parents: { 'vagg-a': ['vagg-b'], 'vagg-b': ['plan1'] } },
    { name: 'a ring in one change', steps: [{ layer: 'hus', base: 2, data: [say('projekt', null, { Plan1: null }), say('vagg-a', null, { P: 'plan1' })], expect: { code: 'tree' } }], parents: { plan1: ['projekt'] } },
    { name: 'taken back, with a layer under that says something', steps: [{ layer: 'brand', base: 2, data: [], withdraw: [{ path: 'vagg-b', part: 'attributes', name: FIRE }], expect: { version: 3, merged: false } }], after: { 'vagg-b': { [FIRE]: 'EI30' } } },
    { name: 'taken back, with nothing under', steps: [{ layer: 'hus', base: 2, data: [], withdraw: [{ path: 'vagg-a', part: 'attributes', name: 'ljud' }], expect: { version: 3, merged: false } }], after: { 'vagg-a': { [FIRE]: 'EI30', ljud: null } } },
    { name: 'taken back and changed', steps: [
      { layer: 'brand', base: 2, data: [], withdraw: [{ path: 'vagg-b', part: 'attributes', name: FIRE }], expect: { version: 3, merged: false } },
      { layer: 'brand', base: 2, data: [say('vagg-b', { [FIRE]: 'EI90' })], expect: { code: 'version_conflict', conflicts: [['value', 'vagg-b', 'attributes', FIRE, v('EI60'), WITHDRAWN, v('EI90'), 3]] } }], after: { 'vagg-b': { [FIRE]: 'EI30' } } },
    { name: 'null takes away, also what a layer under says', steps: [{ layer: 'brand', base: 2, data: [say('vagg-a', { [FIRE]: null })], expect: { version: 3, merged: false } }], after: { 'vagg-a': { [FIRE]: null, ljud: 40 } } },
    { name: '1 and 1.0 are the same number', steps: [
      { layer: 'hus', base: 2, data: '[{"path":"vagg-a","attributes":{"ljud":1}}]', expect: { version: 3, merged: false } },
      { layer: 'hus', base: 2, data: '[{"path":"vagg-a","attributes":{"ljud":1.0}}]', expect: { version: 4, merged: true } }], after: { 'vagg-a': { ljud: 1 } } },
    { name: 'true is no 1', steps: [
      { layer: 'hus', base: 2, data: [say('vagg-a', { ljud: true })], expect: { version: 3, merged: false } },
      { layer: 'hus', base: 2, data: [say('vagg-a', { ljud: 1 })], expect: { code: 'version_conflict', conflicts: [['value', 'vagg-a', 'attributes', 'ljud', v(40), v(true), v(1), 3]] } }], after: { 'vagg-a': { ljud: true } } },
    { name: 'the same change twice', steps: [
      { layer: 'hus', base: 2, data: [say('vagg-a', { ljud: 44 })], expect: { version: 3, merged: false } },
      { layer: 'brand', base: 3, data: [say('vagg-a', { [FIRE]: 'EI90' })], expect: { version: 4, merged: false } },
      { repeat: 0, expect: { version: 3, repeated: true } }], after: { 'vagg-a': { ljud: 44 } } },
    { name: 'a chain that is not the version\'s', steps: [{ layer: 'hus', base: 2, chain: 'ab'.repeat(32), data: [say('vagg-a', { ljud: 44 })], expect: { code: 'base_changed' } }], after: { 'vagg-a': { ljud: 40 } } },
    { name: 'a version that is not there', steps: [{ layer: 'hus', base: 7, chain: 'ab'.repeat(32), data: [say('vagg-a', { ljud: 44 })], expect: { code: 'base_changed' } }] },
    { name: 'two conflicts are told at once', steps: [
      { layer: 'hus', base: 2, data: [say('vagg-a', { [FIRE]: 'EI90', ljud: 44 })], expect: { version: 3, merged: false } },
      { layer: 'hus', base: 2, data: [say('vagg-a', { [FIRE]: 'EI60', ljud: 48, ny: 1 })], expect: { code: 'version_conflict', conflicts: [['value', 'vagg-a', 'attributes', FIRE, v('EI30'), v('EI90'), v('EI60'), 3], ['value', 'vagg-a', 'attributes', 'ljud', v(40), v(44), v(48), 3]] } }], after: { 'vagg-a': { ny: null } } },
    { name: 'two layers that say different are no conflict', steps: [
      { layer: 'brand', base: 2, data: [say('vagg-a', { [FIRE]: 'EI60' })], expect: { version: 3, merged: false } },
      { layer: 'hus', base: 2, data: [say('vagg-a', { [FIRE]: 'EI90' })], expect: { version: 4, merged: true } }], after: { 'vagg-a': { [FIRE]: 'EI60' } } },
    { name: 'letters beyond ASCII, and a new object in a wall', steps: [{ layer: 'hus', base: 2, data: [say('hylla', { [NAME]: 'Hylla på väggen 🏠' }), say('vagg-a', null, { Hylla: 'hylla' })], expect: { version: 3, merged: false } }], after: { hylla: { [NAME]: 'Hylla på väggen 🏠' } }, parents: { hylla: ['vagg-a'] } },
    { name: 'a child nobody has said anything of', steps: [{ layer: 'hus', base: 2, data: [say('vagg-a', null, { X: 'saknas' })], expect: { code: 'dangling_reference' } }] },
    { name: 'the same thing twice in a change', steps: [{ layer: 'hus', base: 2, data: [say('vagg-a', { ljud: 1 }), say('vagg-a', { ljud: 2 })], expect: { code: 'invalid_change' } }] },
    { name: 'a path by way of a name', steps: [{ layer: 'hus', base: 2, data: [say('vagg-a/Fonster', { bredd: 1 })], expect: { code: 'invalid_change' } }] },
    { name: 'a layer that is not there', steps: [{ layer: 'el', base: 2, data: [say('vagg-a', { ljud: 1 })], expect: { code: 'invalid_change' } }] },
    { name: 'an address as author', steps: [{ layer: 'hus', base: 2, author: 'asa@example.org', data: [say('vagg-a', { ljud: 1 })], expect: { code: 'invalid_change' } }] },
    { name: 'a form with another number', steps: [{ layer: 'hus', base: 2, form: 'dataregium-ifcx-change/2', data: [say('vagg-a', { ljud: 1 })], expect: { code: 'invalid_change' } }] },
    { name: 'a name twice in one object', steps: [{ layer: 'hus', base: 2, data: '[{"path":"vagg-a","attributes":{"ljud":1,"ljud":2}}]', expect: { code: 'invalid_change', field: 'ifcx.data[0].attributes.ljud' } }], after: { 'vagg-a': { ljud: 40 } } },
    { name: 'a name twice, once written with an escape', steps: [{ layer: 'hus', base: 2, data: '[{"path":"vagg-a","attributes":{"ljud":1,"lj\\u0075d":2}}]', expect: { code: 'invalid_change', field: 'ifcx.data[0].attributes.ljud' } }] },
    { name: 'a name twice deep in a value', steps: [{ layer: 'hus', base: 2, data: '[{"path":"vagg-a","attributes":{"ljud":[0,{"a":{"b":1,"b":1}}]}}]', expect: { code: 'invalid_change', field: 'ifcx.data[0].attributes.ljud[1].a.b' } }] },
    { name: 'the same name in two objects, and quotes in a text', steps: [{ layer: 'hus', base: 2, data: '[{"path":"vagg-a","attributes":{"ljud":[{"a":1},{"a":1}],"text":"\\"ljud\\":1, {\\\\"}}]', expect: { version: 3, merged: false } }], after: { 'vagg-a': { ljud: [{ a: 1 }, { a: 1 }], text: '"ljud":1, {\\' } } },
    { name: 'NaN', steps: [{ layer: 'hus', base: 2, data: '[{"path":"vagg-a","attributes":{"ljud":NaN}}]', expect: { code: 'invalid_change', field: 'ifcx.data[0].attributes.ljud' } }] },
    { name: 'Infinity', steps: [{ layer: 'hus', base: 2, data: '[{"path":"vagg-a","attributes":{"ljud":[1,-Infinity]}}]', expect: { code: 'invalid_change', field: 'ifcx.data[0].attributes.ljud[1]' } }] },
    { name: 'a number too great to be one', steps: [{ layer: 'hus', base: 2, data: '[{"path":"vagg-a","attributes":{"ljud":1e999}}]', expect: { code: 'invalid_change', field: 'ifcx.data[0].attributes.ljud' } }] },
    { name: 'nested as deep as it may be', steps: [{ layer: 'hus', base: 2, data: `[{"path":"vagg-a","attributes":{"ljud":${'['.repeat(DEPTH - 5)}1${']'.repeat(DEPTH - 5)}}}]`, expect: { version: 3, merged: false } }] },
    { name: 'nested one level deeper', steps: [{ layer: 'hus', base: 2, data: `[{"path":"vagg-a","attributes":{"ljud":${'['.repeat(DEPTH - 4)}1${']'.repeat(DEPTH - 4)}}}]`, expect: { code: 'invalid_change' } }] },
    { name: 'a message in the change', steps: [{ layer: 'hus', base: 2, more: { message: 'x' }, data: [say('vagg-a', { ljud: 1 })], expect: { code: 'invalid_change', field: 'message' } }] },
    { name: 'said and taken back about an object another has taken away', steps: [
      { layer: 'hus', base: 2, data: [say('fonster', { bredd: 1000 })], expect: { version: 3, merged: false } },
      { layer: 'hus', base: 3, data: [], withdraw: [{ path: 'fonster', part: 'attributes', name: 'bredd' }], expect: { version: 4, merged: false } },
      { layer: 'hus', base: 2, data: [say('plan1', null, { A: null })], expect: { version: 5, merged: true } }], parents: { 'vagg-a': [] } },
    { name: 'said and changed back about an object another has taken away', steps: [
      { layer: 'hus', base: 2, data: [say('fonster', { bredd: 1000 })], expect: { version: 3, merged: false } },
      { layer: 'hus', base: 3, data: [say('fonster', { bredd: 1200 })], expect: { version: 4, merged: false } },
      { layer: 'hus', base: 2, data: [say('plan1', null, { A: null })], expect: { version: 5, merged: true } }], parents: { 'vagg-a': [] } },
  ];
  const STATUS = { invalid_change: 400, tree: 400, base_changed: 409, version_conflict: 412, too_large: 413, dangling_reference: 422 };
  /** The sum of a change is that of its bytes, and the chain goes on from the version before. */
  const SUMS = { text: '{"å":"🏠"}', sum: '5f867919b4cdd85740fdb033667f8f676c8031a341a4fd87b7d41b6b1004812b', chain: ['7ba197c8c4ad5ac2b6507af0abc0c21f1baec920f4876c706c6f801c0fced457', 'c739f42f2499d101d18a9593528652210589dea5d9e6ac5d860e61dcba79a2c9'] };
  D.define('tests/fixtures/ifcx-change-facit', [], () => ({ LAYERS, CASES, SUMS, DEPTH, STATUS }));
})();
