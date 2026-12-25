// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** What the app takes from the core 1.95.0 (P-1814): its refusals of a person in an approval in words, and symbols that say what the insulation tools do. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });

  test('core 1.95: a person in an approval that the core refuses is refused in words', async (assert) => {
    await ready(['ai']); const words = D.require('ai/core-words');
    for (const role of ['requested_by_person', 'given_by_person']) {
      assert.equal(words.wordsOf(`${role} must be {given_name, family_name}, {} to take the person off, or null`), t('core.err.approval.person'));
      assert.equal(words.wordsOf(`${role} needs a given_name or a family_name; {} takes the person off`), t('core.err.approval.noname'));
    }
    return 'ok';
  });

  test('core 1.95: insulation and service space have glyphs of the app\'s own', async (assert) => {
    await ready(['ai', 'bearbeta']); const { ICONS } = D.require('ui/bearbeta/insulate-tool'); const { own } = D.require('ui/icons');
    assert.ok(Object.values(ICONS).every((/** @type {any} */ n) => own.includes(n)), JSON.stringify(ICONS));
    return 'ok';
  });

  test('core 1.95 with Python: a person beside the organisation is written, read, and taken off again', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'bearbeta']); const w = D.require('ai/write-tools'); const io = D.require('data/ifc-ops'); const approvals = D.require('data/model-approvals'); const made = /** @type {string[]} */ ([]);
    const load = async (/** @type {any} */ bytes) => { const id = (await D.require('io/import').run(new File([bytes], 'godk.ifc'), { format: 'model' }, null, 'Godk')).id; made.push(id); return id; };
    /** The file with one approval of its first wall. @param {string} ds @param {any} who */
    const approve = async (ds, who) => {
      const wall = Number((await D.require('data/model').rowsOf(ds, "select id from data where typ like 'IfcWall%' order by id limit 1"))[0].id); const cs = w.create('core195');
      const r = w.call(cs, 'set_approval', Object.assign({ name: 'Etapp 3', ids: [wall] }, who), { by: 'hand' }); assert.ok(r.ok, JSON.stringify(r));
      const out = await io.previewChangeset(ds, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); return out.bytes;
    };
    try {
      const one = await load(await approve(await load(D.require('tests/fixtures/core182').house), { given_by: 'Bygg AB', given_by_person: { given_name: 'Test', family_name: 'Testsson' } }));
      const a = (await approvals.read(one)).approvals.find((/** @type {any} */ x) => x.name === 'Etapp 3'); assert.deepEqual([a.giver, a.giverPerson && a.giverPerson.given, a.giverPerson && a.giverPerson.family], ['Bygg AB', 'Test', 'Testsson'], JSON.stringify(a));
      const two = await load(await approve(one, { given_by_person: {} }));
      const b = (await approvals.read(two)).approvals.find((/** @type {any} */ x) => x.name === 'Etapp 3'); assert.equal(b.giver, 'Bygg AB', JSON.stringify(b)); assert.ok(!b.giverPerson, JSON.stringify(b));
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 300000);
})();
