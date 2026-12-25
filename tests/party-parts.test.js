// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for Ansvar per fackområde (P-86, ui/bearbeta/party-parts): the parts of a model, their steps and the dialog. Made-up companies only. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const parts = () => D.ensure(['draw', 'ai'], () => D.require('ui/bearbeta/party-parts'));
  const ELEMENTS = [{ id: 1, typ: 'IfcWall', namn: 'Vägg' }, { id: 2, typ: 'IfcDoor', namn: 'Dörr' }, { id: 3, typ: 'IfcDuctSegment', namn: 'Kanal' }, { id: 4, typ: 'IfcDuctSegment', namn: 'Kanal' }, { id: 5, typ: 'IfcOpeningElement', namn: 'Hål' }];
  const DS = { id: 'ds-parts', name: 'Huset', rowCount: 5, model: { parties: [{ organization: 'Exempel Arkitekter AB' }], groups: [{ kind: 'party', name: 'Exempel Luft AB', ids: [4] }] } };

  test('party-parts: a model\'s parts by discipline, and an organisation for each as steps that leave the elements with a party of their own', async (assert) => {
    const p = await parts(); const writeTools = D.require('ai/write-tools');
    const rows = p.partsOf(DS, ELEMENTS);
    assert.deepEqual(rows.map((r) => [r.discipline, r.ids, Array.from(r.held)]).sort(), [['arc', [1, 2], []], ['hvac', [3, 4], [['Exempel Luft AB', [4]]]]], 'an opening is nobody\'s part');
    const places = ['IfcProject', 'IfcSite', 'IfcBuilding', 'IfcBuildingStorey', 'IfcRoad'].map((typ, i) => ({ id: 90 + i, typ, namn: typ }));
    assert.deepEqual(p.partsOf(DS, ELEMENTS.concat(places)).map((r) => r.discipline).sort(), ['arc', 'hvac'], 'nor is the site, the building or a storey (G454)');
    const given = { hvac: { organization: ' Exempel VVS AB ', role: 'MECHANICALENGINEER' }, arc: { organization: '', role: 'ARCHITECT' } };
    const kept = p.stepsFor(rows, given);
    assert.deepEqual([kept.steps.map((x) => [x.args.ids, x.args.organization, x.args.remove]), kept.kept, kept.given], [[[[3], 'Exempel VVS AB', null]], 1, 1], 'the other party\'s duct is left, and a role alone says nothing');
    const all = p.stepsFor(rows, given, { replace: true });
    assert.deepEqual(all.steps.map((x) => [x.args.ids, x.args.organization, x.args.remove]), [[[4], 'Exempel Luft AB', true], [[3, 4], 'Exempel VVS AB', null]], 'it leaves the old party first');
    const cs = writeTools.create('party-parts');
    for (const x of all.steps) { const out = writeTools.call(cs, x.tool, x.args); assert.ok(out.ok, JSON.stringify(out)); }
    assert.equal(cs.ops[1].role, 'MECHANICALENGINEER');
    assert.deepEqual(p.stepsFor(rows, { arc: { organization: 'Exempel Arkitekter AB', role: '' } }, { whole: 'Exempel Arkitekter AB' }).steps, [], 'the file\'s own party answers already');
    const most = D.require('ai/model-ops').LIMITS.max_ids;
    const many = p.partsOf(DS, Array.from({ length: most + 1 }, (_x, i) => ({ id: i + 10, typ: 'IfcWall', namn: '' })));
    assert.deepEqual(p.stepsFor(many, { arc: { organization: 'A AB', role: '' } }).steps.map((x) => x.args.ids.length), [most, 1], 'in steps of what one takes');
    assert.ok(Object.values(p.ROLE).every((r) => writeTools.ROLES.includes(r)), 'the roles are IFC\'s');
  });

  test('party-parts: the dialog has a row per discipline, says what is missing and adds the steps', async (assert) => {
    const p = await parts(); const { t } = D.require('ui/i18n'); const datasets = D.require('data/datasets');
    const real = datasets.ensureOpen; const toasts = []; let added = null; let opened = 0;
    const ctx = { ui: { toast: { show: (m) => toasts.push(m) }, dialog: { open: async ({ body }) => {
      opened++;
      if (!body.isConnected) document.body.appendChild(body);
      if (opened === 1) { assert.deepEqual(Array.from(body.querySelectorAll('[data-party-part]'), (x) => x.getAttribute('data-party-part-count')), ['2', '2']); return true; }
      assert.equal(body.querySelector('[data-party-parts-error]').textContent, t('party.parts.err.none'));
      const org = body.querySelector('[data-party-parts-organization="hvac"]'); org.value = 'Exempel VVS AB'; org.dispatchEvent(new Event('input', { bubbles: true }));
      const sw = body.querySelector('[data-party-parts-replace]'); sw.checked = true; sw.dispatchEvent(new Event('change'));
      setTimeout(() => body.remove(), 0);
      return true;
    } } } };
    datasets.ensureOpen = async () => ({ engine: { exec: async () => [{ values: ELEMENTS.map((e) => [e.id, e.typ, e.namn]) }] } });
    try {
      assert.equal(await p.open(ctx, DS, (steps) => { added = steps; return true; }), true);
    } finally { datasets.ensureOpen = real; }
    assert.deepEqual(added.map((x) => [x.tool, x.args.ids, x.args.organization, x.args.role]), [['assign_actor', [4], 'Exempel Luft AB', null], ['assign_actor', [3, 4], 'Exempel VVS AB', 'MECHANICALENGINEER']]);
    assert.equal(toasts.length, 1);
  });
})();
