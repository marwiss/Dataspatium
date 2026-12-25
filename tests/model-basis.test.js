// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Projektets grund (P-78): data/model-basis' units with their symbols and factors, the contexts with their subcontexts and
 * north, what another schema lacks, and the panel (ui/bearbeta/basis-panel) with a unit changed as a step.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ifc = (list) => new TextEncoder().encode(['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('b.ifc','2026-12-22T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;'].concat(list, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n'));
  const MODEL = ifc(["#1=IFCPROJECT('0Basis0000000000000001',$,'Kv. Provet',$,$,$,$,(#30),#2);", '#2=IFCUNITASSIGNMENT((#3,#4,#5,#6,#7,#8,#9));',
    '#3=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#4=IFCSIUNIT(*,.AREAUNIT.,.MILLI.,.SQUARE_METRE.);', "#5=IFCCONVERSIONBASEDUNIT(#10,.PLANEANGLEUNIT.,'DEGREE',#11);", '#6=IFCSIUNIT(*,.MASSUNIT.,.KILO.,.GRAM.);', "#7=IFCMONETARYUNIT('SEK');",
    '#8=IFCDERIVEDUNIT((#13,#14,#15),.THERMALTRANSMITTANCEUNIT.,$);', '#9=IFCSIUNIT(*,.THERMODYNAMICTEMPERATUREUNIT.,$,.DEGREE_CELSIUS.);', '#10=IFCDIMENSIONALEXPONENTS(0,0,0,0,0,0,0);', '#11=IFCMEASUREWITHUNIT(IFCPLANEANGLEMEASURE(0.0174532925199433),#12);', '#12=IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.);',
    '#13=IFCDERIVEDUNITELEMENT(#16,1);', '#14=IFCDERIVEDUNITELEMENT(#17,-2);', '#15=IFCDERIVEDUNITELEMENT(#18,-1);', '#16=IFCSIUNIT(*,.POWERUNIT.,$,.WATT.);', '#17=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#18=IFCSIUNIT(*,.THERMODYNAMICTEMPERATUREUNIT.,$,.KELVIN.);',
    "#30=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#31,#34);", "#40=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#30,$,.MODEL_VIEW.,$);", "#41=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Annotation','Plan',*,*,*,*,#30,0.02,.PLAN_VIEW.,$);", "#42=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Plan',2,$,#31,$);",
    '#31=IFCAXIS2PLACEMENT3D(#32,$,$);', '#32=IFCCARTESIANPOINT((0.,0.,0.));', '#34=IFCDIRECTION((0.5,0.866025403784439));',
    "#50=IFCSHADINGDEVICE('0Basis0000000000000050',$,$,$,$,$,$,$,$);", "#51=IFCWALL('0Basis0000000000000051',$,$,$,$,$,$,$,$);", "#52=IFCWALL('0Basis0000000000000052',$,$,$,$,$,$,$,$);"]);
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }

  test('model basis: the units with their symbols and what one is in SI, the contexts, and what another schema lacks', async (assert) => {
    await D.ensure(['ai']);
    const basis = D.require('data/model-basis');
    const got = await basis.load(MODEL);
    assert.deepEqual([got.schema, got.project.name], ['IFC4', 'Kv. Provet']);
    assert.deepEqual(got.units.map((u) => [u.kind, u.symbol, u.factor === null ? null : Number(u.factor.toPrecision(6))]), [['LENGTHUNIT', 'mm', 0.001], ['AREAUNIT', 'mm²', 0.000001], ['PLANEANGLEUNIT', 'DEGREE', 0.0174533], ['MASSUNIT', 'kg', 1], ['MONETARYUNIT', 'SEK', null],
      ['THERMALTRANSMITTANCEUNIT', 'W/(m²·K)', 1], ['THERMODYNAMICTEMPERATUREUNIT', '°C', null]]);
    assert.deepEqual(got.contexts.map((c) => [c.id, c.identifier, c.type, c.parent, c.view, c.own]), [[30, '', 'Model', null, '', true], [40, 'Body', 'Model', 30, 'MODEL_VIEW', true], [41, 'Annotation', 'Plan', 30, 'PLAN_VIEW', true], [42, '', 'Plan', null, '', false]]);
    assert.deepEqual([got.contexts[0].dimension, got.contexts[0].precision, got.contexts[0].north, got.contexts[0].northId, got.contexts[2].scale], [3, 0.00001, 30, 34, 0.02]);
    const tables = { IFC4: { entities: { IFCWALL: { n: 'IfcWall' }, IFCSHADINGDEVICE: { n: 'IfcShadingDevice' } } }, IFC2X3: { entities: { IFCWALL: { n: 'IfcWall' } } } };
    assert.deepEqual(basis.lacking({ IFCWALL: 2, IFCSHADINGDEVICE: 1 }, tables, 'IFC4', 'IFC2X3'), [{ cls: 'IfcShadingDevice', n: 1 }]);
    return 'ok';
  }, 60000);

  test('model basis panel (view): the units and contexts listed, a unit changed as a step, and the classes IFC2X3 lacks', async (assert) => {
    const panels = await D.ensure(['ai'], () => D.require('ui/bearbeta/basis-panel'));
    const steps = /** @type {any[]} */ ([]);
    const panel = panels.create({ ui: { toast: { show: () => {} }, button: D.require('ui/basic').button } }, { add: async (tool, args) => { steps.push(Object.assign({ tool }, args)); return { ref: 'x' }; }, ops: () => steps });
    document.body.appendChild(panel.el);
    try {
      await panel.show('k', async () => MODEL);
      const q = (sel) => /** @type {any} */ (panel.el.querySelector(sel));
      assert.equal(q('[data-basis-units]').getAttribute('data-basis-units'), '7');
      assert.equal(q('[data-basis-contexts]').getAttribute('data-basis-contexts'), '4');
      q('[data-basis-open="3"]').click();
      await waitFor(() => panel.card.now && panel.card.now.id === 3, 20000, 'the unit\'s card');
      assert.ok(q('[data-basis-note]'), 'that the numbers stay as they are');
      const prefix = q('[data-record-field="Prefix"]');
      prefix.value = 'CENTI';
      assert.equal(await panel.card.apply(), true, panel.card.state.error);
      assert.deepEqual(steps.pop(), { tool: 'set_entity_attributes', id: 3, attributes: { Prefix: { enum: 'CENTI' } } });
      assert.ok(/30/.test(q('[data-basis-record="30"]').textContent), 'true north beside its context');
      await panel.compare('IFC2X3');
      assert.equal(q('[data-basis-lacks]').getAttribute('data-basis-lacks'), '1', panel.state.error);
      assert.ok(q('[data-basis-lack="IfcShadingDevice"]'));
      // The units, a context and north as steps of their own (core 1.58.0).
      const form = (name) => { q(`[data-basis-form="${name}"]`).click(); assert.ok(q(`[data-op-form="${name}"]`), name + ' opens'); return panel.form().view; };
      const units = form('units');
      // The file's DEGREE and the list's deg are one unit (G302).
      assert.equal(units.state.values.angle, 'deg'); assert.ok(q('[data-basis-record="5"]').textContent.endsWith(D.t('basis.unit.degrees')), q('[data-basis-record="5"]').textContent);
      assert.equal(D.require('ai/core-words').noteOf('units converted (length from m to mm, angle from rad to deg): 9 values recalculated in 4 instances'), D.t('core.note.units.done', { units: ['length', 'angle'].map((k, i) => D.t('core.units.from', { what: D.t('ai.change.units.' + k), from: ['m', 'rad'][i], to: ['mm', '°'][i] })).join(', '), n: '9', m: '4' }));
      Object.assign(units.state.values, { length: 'm', currency: 'eur' });
      assert.equal(await units.go(), true, units.state.error);
      assert.deepEqual(steps.pop(), { tool: 'set_units', length: 'm', currency: 'EUR', convert: true }, 'only what differs, the numbers recalculated');
      Object.assign(units.state.values, { length: 'mm', currency: 'SEK' });
      assert.equal(await units.go(), false, 'nothing differs');
      const context = form('context');
      assert.equal(await context.go(), true);
      assert.deepEqual(steps.pop(), { tool: 'create_context', type: 'Model', identifier: 'Body', target_view: 'MODEL_VIEW' });
      // A field nothing is written in takes no north away (G299); that is a button of its own.
      const north = form('north'); north.state.values.angle = ' ';
      assert.equal(await north.go(), false, 'an empty field is told of'); assert.equal(steps.length, 0);
      q('[data-basis-north-remove]').click(); await waitFor(() => steps.length, 5000, 'the step that removes north');
      assert.deepEqual(steps.pop(), { tool: 'set_true_north', angle: null });
      north.state.values.angle = '12,5';
      assert.equal(await north.go(), true);
      assert.deepEqual(steps.pop(), { tool: 'set_true_north', angle: 12.5 });
      assert.equal(q('[data-op-form]'), q('[data-op-form="north"]'), 'one form at a time');
      assert.ok(!q('[data-basis-rewrite]'), 'no way back to an earlier schema');
      await panel.compare('IFC4X3');
      assert.equal(q('[data-basis-rewrite]').getAttribute('data-basis-rewrite'), 'IFC4X3', 'a later schema can be written');
      assert.equal(q('[data-basis-lacks]').getAttribute('data-basis-lacks'), '0');
      const bare = Array.from(panel.el.querySelectorAll('dm-button')).filter((b) => !(b.getAttribute('title') || b.querySelector('button[data-tip]')));
      assert.deepEqual(bare.map((b) => b.outerHTML.slice(0, 120)), [], 'every button has its tip');
    } finally { panel.destroy(); }
    return 'ok';
  }, 120000);
})();
