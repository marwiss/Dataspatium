// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for an IFC file taken in as a part of a model of the workspace, or as a model of its own (P-89, ui/import/model-part). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const fixtures = D.require('tests/fixtures/ifc');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const parts = () => D.ensure(['import', 'draw'], () => D.require('ui/import/model-part'));

  test('model part: the choice is the workspace\'s IFC models, and the link is made once the file is in', async (assert) => {
    const p = await parts(); const made = [];
    const take = async (name) => { const m = await importer.run(fixtures.ifcFile({ name: name + '.ifc', walls: 1 }), { format: 'model' }, null, name); made.push(m.id); return m; };
    try {
      const host = await take('Del A'); const part = await take('Del K');
      const all = [host, part, { id: 'x', kind: 'table', name: 'T' }, { id: 'y', kind: 'model', name: 'D', model: { format: 'dxf' } }, Object.assign({}, host, { id: 'z', trashed: true })];
      assert.deepEqual(p.hosts(all).map((d) => d.id), [host.id, part.id], 'no table, drawing or model in the bin');
      const choice = { part: '' };
      const field = p.field({ choice, datasets: all });
      assert.ok(field && p.field({ choice, datasets: [] }) === null, 'nothing to be a part of: no choice');
      field.value = host.id; field.dispatchEvent(new Event('change', { bubbles: true }));
      assert.equal(choice.part, host.id);
      assert.equal(await p.join(part, '', all), null, 'a model of its own');
      const joined = await p.join(part, choice.part, all);
      assert.deepEqual([joined.kind, joined.id, joined.text], ['ok', host.id, t('intake.part.done', { name: 'Del K', host: 'Del A' })]);
      const links = D.require('data/model-links');
      assert.deepEqual(await links.read(host.id), [part.id]);
      let opened = '';
      const line = p.result(joined, (id) => { opened = id; });
      /** @type {any} */ (line.querySelector('[data-intake-open]')).click();
      assert.equal(opened, host.id);
      // A model with all the parts it has room for keeps them.
      await links.write(host.id, Array.from({ length: links.MOST }, (_x, i) => 'full-' + i));
      assert.equal((await p.join(part, host.id, all)).kind, 'warn');
      assert.equal((await links.read(host.id)).length, links.MOST);
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 60000);
})();
