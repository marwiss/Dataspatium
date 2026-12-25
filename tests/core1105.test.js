// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of core 1.105.0 (catalogue 1.90.0): set_port_sizes as a step, in words and from Portar in Rördelar (P-2083). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ names) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(names, () => resolve(null))).catch(reject); });

  test('core 1.105.0: the sizes of the ports, of those named or the whole model, and what the core says of it (P-2083)', async (assert) => {
    await ready(['ai']); const w = D.require('ai/write-tools'); const cs = w.create('core1105'); const { t } = D.require('ui/i18n');
    const step = (/** @type {any} */ args) => { const r = w.call(cs, 'set_port_sizes', args); assert.ok(r.ok, r.error || ''); return cs.ops[cs.ops.length - 1]; };
    assert.deepEqual([step({ ids: null }), step({ ids: [7, 7, 8] })], [{ tool: 'set_port_sizes' }, { tool: 'set_port_sizes', ids: [7, 8] }]);
    assert.ok(w.call(cs, 'set_port_sizes', { ids: [] }).error, 'an empty list is refused'); assert.equal(cs.ops.length, 2);
    assert.equal(w.describe(cs.ops[0]), t('ai.change.set_port_sizes.all')); assert.equal(w.describe(cs.ops[1]), t('ai.change.set_port_sizes', { ids: '7, 8' }));
    const words = D.require('ai/core-words');
    assert.equal(words.noteOf('12 ports got their sizes'), t('core.note.net.portsize.given', { n: '12' }));
    assert.equal(words.noteOf('none of the 12 ports lacks a size that its drawing tells'), t('core.note.net.portsize.none', { n: '12' }));
    const other = words.noteOf("port #5 'In' of IfcPipeSegment #4 'A' says another OuterDiameter in Pset_DistributionPortTypePipe than its drawing does, and is left as it is; see which is right"); assert.ok(other.includes('OuterDiameter') && !/drawing does/.test(other), other);
    return 'ok';
  }, 60000);

  test('core 1.105.0: Portar has a button for the sizes the model lacks, not in IFC2X3 (P-2083)', async (assert) => {
    await ready(['engines', 'ai', 'model-new', 'draw', 'bearbeta', 'kontrollera']); const s = /** @type {any} */ ({ tool: 'fitting', error: '' }); let schema = 'IFC4'; const added = /** @type {any[]} */ ([]);
    const kit = { s, schema: () => schema, ops: () => [], letGo() {}, render() {}, view: () => null, datasetId: () => 'x', textField: () => null, addAll: (/** @type {any[]} */ list) => { added.push(...list); return true; } };
    const tool = D.require('ui/bearbeta/port-tool').create(kit, { kind: 'port', name: '' }); const button = () => tool.fields().find((/** @type {any} */ x) => x && x.getAttribute && x.getAttribute('data-model-tools-form') === 'fitting.port.sizes');
    button().click(); assert.deepEqual(added, [{ tool: 'set_port_sizes', args: { ids: null } }]);
    schema = 'IFC2X3'; assert.equal(button(), undefined);
    return 'ok';
  }, 60000);
})();
