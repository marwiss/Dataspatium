// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The delivery check of a road (analysis/road-delivery, P-1936): a whole file has no findings, a file with one fault gets that finding
 * and no other, an IFC4 file is told that roads need IFC 4.3 and nothing more, and the card with its way to issues. Made-up files only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ timeoutMs, /** @type {string} */ label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }
  /** Every sign has a name. */
  const IDS = '<?xml version="1.0" encoding="UTF-8"?><ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema"><info><title>Skyltkrav</title></info><specifications><specification name="Skylten har ett namn" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="0" maxOccurs="unbounded"><entity><name><simpleValue>IFCSIGN</simpleValue></name></entity></applicability><requirements><attribute cardinality="required"><name><simpleValue>Name</simpleValue></name></attribute></requirements></specification></specifications></ids>';
  const ids = () => ({ name: 'skylt.ids', title: 'Skyltkrav', bytes: new TextEncoder().encode(IDS), pick: '' });

  /** A street of 100 m with its road, a part with a kerb in it, a sign tied to the line, stations and a place on the map; `spoil` names the check that is to find a fault. @param {string[]} spoil */
  function road(...spoil) {
    const bad = (/** @type {string} */ id) => spoil.includes(id); const m = D.require('tests/fixtures/small-ifc').start({ name: 'vag.ifc' });
    const nest = (/** @type {number} */ whole, /** @type {number[]} */ parts) => m.add(`IFCRELNESTS('${m.G()}',$,$,$,#${whole},${m.list(parts)})`);
    const straight = (/** @type {string} */ at) => m.add(`IFCALIGNMENTSEGMENT('${m.G()}',$,$,$,$,$,$,#${m.add(`IFCALIGNMENTHORIZONTALSEGMENT($,$,#${m.add(`IFCCARTESIANPOINT((${at}))`)},0.,0.,0.,50.,$,.LINE.)`)})`);
    const line = m.add(`IFCALIGNMENT('${m.G()}',$,'Storgatan',$,$,#${m.place(10, 20, 5)},$,$)`); const plan = m.add(`IFCALIGNMENTHORIZONTAL('${m.G()}',$,$,$,$,$,$)`); nest(plan, [straight('0.,0.'), straight(bad('D07') ? '50.,0.005' : '50.,0.')]);
    const at = m.add(`IFCLINEARPLACEMENT($,#${m.add(`IFCAXIS2PLACEMENTLINEAR(#${m.add('IFCPOINTBYDISTANCEEXPRESSION(IFCLENGTHMEASURE(0.),$,$,$,$)')},$,$)`)},$)`);
    const start = m.add(`IFCREFERENT('${m.G()}',$,'Start',$,$,#${at},$,.STATION.)`); if (!bad('D04')) m.properties([start], 'Pset_Stationing', { Station: 'IFCLENGTHMEASURE(1000.)' }); nest(line, [plan, start]);
    const sign = m.add(`IFCSIGN('${m.G()}',$,${bad('D08') ? '$' : "'Skylt'"},$,$,#${m.place(bad('D05') ? -20 : 60, 23, 5)},#${m.box(1, 1, 3)},$,$)`); m.add(`IFCRELPOSITIONS('${m.G()}',$,$,$,#${line},(#${sign}))`);
    const kerb = m.add(`IFCKERB('${m.G()}',$,'Kantsten',$,$,#${m.place(50, 23.5, 5)},#${m.box(40, 0.3, 0.2)},$,$)`); m.contain(m.storeys[0], bad('D03') || bad('D02') ? [sign, kerb] : [sign]);
    if (!bad('D02')) {
      const whole = m.add(`IFCROAD('${m.G()}',$,'Vägen',$,$,#${m.place()},$,$,.ELEMENT.,.NOTDEFINED.)`); const part = m.add(`IFCROADPART('${m.G()}',$,'Delen',$,$,#${m.place()},$,$,.ELEMENT.,.LONGITUDINAL.,.ROADSEGMENT.)`);
      m.aggregate(m.site, [whole]); m.aggregate(whole, [part]); if (!bad('D03')) m.contain(part, [kerb]);
    }
    const context = /** @type {RegExpExecArray} */ (/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(m.text()))[1];
    if (!bad('D06')) m.add(`IFCMAPCONVERSION(#${context},#${m.add("IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$)")},674000.,6580000.,0.,1.,0.,1.)`);
    const text = m.text(); return new File([bad('D01') ? text : text.replace("(('IFC4'))", "(('IFC4X3_ADD2'))")], 'vag.ifc', { type: 'application/octet-stream' });
  }
  const read = (/** @type {File} */ file, /** @type {string} */ name) => D.ensure(['import'], () => D.require('io/import').run(file, { format: 'model' }, null, name));

  test('road delivery: a whole file has no findings, and each fault is found by its own check alone (P-1936)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]); await D.ensure(['kontrollera']); const delivery = D.require('analysis/road-delivery');
    const of = async (/** @type {string[]} */ ...spoil) => { const ds = await read(road(...spoil), 'Väg ' + spoil.join()); made.push(ds.id); return delivery.run(ds.id, { ids: ids() }); };
    const said = (/** @type {any} */ r) => r.checks.filter((/** @type {any} */ c) => c.status === 'fail').map((/** @type {any} */ c) => [c.id, c.count, c.examples[0].typ, delivery.detail(c, c.examples[0])]);
    try {
      const whole = await of(); assert.deepEqual([said(whole), whole.unread, whole.lines, whole.tied, whole.schema, whole.checks.length], [[], [], 1, 1, 'IFC4X3_ADD2', 8]);
      const want = /** @type {Record<string, [string, RegExp]>} */ ({ D02: ['IfcProject', /IfcRoad/], D03: ['IfcKerb', /^$/], D04: ['IfcAlignment', /./], D05: ['IfcSign', /Storgatan/], D06: ['IfcProject', /./], D07: ['IfcAlignment', /^L01 .+: 1$/], D08: ['IfcSign', /Skylten har ett namn/] });
      for (const [id, [typ, words]] of Object.entries(want)) {
        const r = await of(id); const got = said(r); assert.deepEqual(got.map((/** @type {any[]} */ x) => x.slice(0, 3)), [[id, 1, typ]], `${id}: ${JSON.stringify(got)}`); assert.ok(words.test(got[0][3]) && !/road\.|undefined/.test(got[0][3]), got[0][3]);
        assert.deepEqual(r.unread.map((/** @type {any} */ u) => u.key), id === 'D02' ? ['road'] : [], id);
      }
      const old = await of('D01', 'D02', 'D04', 'D06'); assert.deepEqual([said(old).map((/** @type {any[]} */ x) => x[0]), old.unread.map((/** @type {any} */ u) => [u.key, u.checks.length])], [['D01'], [['schema', 7]]], 'an IFC4 file is told of its version and nothing more');
      return 'ok';
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 180000);

  test('road delivery: the card in Kontrollera tries it all on one button, says what was not tried, and makes issues of the findings (P-1936)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]);
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      const ds = await read(road('D03', 'D04'), 'Väg'); made.push(ds.id); const own = await D.ensure(['import'], () => D.require('io/import').run(new File([IDS], 'skylt.ids', { type: 'application/xml' }), { format: 'ids' }, null, 'Skyltkrav')); made.push(own.id); history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset'); shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'road-delivery'); const press = (/** @type {string} */ q) => { const b = card.querySelector(q); (b.querySelector('button') || b).click(); };
      const tried = async () => { press('[data-road-delivery-run]'); await waitFor(() => !card.querySelector('[data-road-delivery-counts]'), 5000, 'the check at work').catch(() => {}); await waitFor(() => card.querySelector('[data-road-delivery-counts], [data-road-delivery-error]'), 30000, 'the result'); assert.ok(!card.querySelector('[data-road-delivery-error]'), card.textContent); return Array.from(card.querySelectorAll('[data-road-delivery-check]')).map((x) => /** @type {Element} */ (x).getAttribute('data-road-delivery-check')); };
      assert.deepEqual(await tried(), ['D03', 'D04']); assert.equal(card.querySelector('[data-road-delivery-unread]').getAttribute('data-road-delivery-unread'), 'ids', 'no IDS chosen');
      const pick = card.querySelector('[data-road-delivery-ids]'); await waitFor(() => (pick.options || []).some((/** @type {any} */ x) => x.value === 'ds:' + own.id), 5000, 'the IDS in the list'); pick.value = 'ds:' + own.id; pick.dispatchEvent(new Event('change'));
      assert.deepEqual(await tried(), ['D03', 'D04']); assert.ok(!card.querySelector('[data-road-delivery-unread]') && /D08/.test(card.querySelector('[data-road-delivery-passed]').textContent), card.textContent); assert.ok(!/road\.delivery\.|undefined|NaN/.test(card.textContent), card.textContent);
      const delivery = D.require('analysis/road-delivery'); const gathered = await delivery.defectsOf(ds.id, await delivery.run(ds.id)); const issues = await D.require('analysis/defect-issues').issuesOf(await datasets.get(ds.id), gathered.defects, gathered);
      assert.equal(issues.length, 2); assert.ok(/D03/.test(issues[0].title) && /Kantsten/.test(issues[0].description) && issues[0].viewpoint.components.selection.length === 1, JSON.stringify(issues[0]));
      const open = shell.ctx.ui.dialog.open; let asked = ''; shell.ctx.ui.dialog.open = async (/** @type {any} */ o) => { asked = Array.from(o.body.querySelectorAll('[data-defects-pick]')).map((x) => /** @type {Element} */ (x).getAttribute('data-defects-pick')).join(); return null; };
      try { press('[data-road-delivery-send]'); await waitFor(() => asked, 10000, 'the question before sending'); } finally { shell.ctx.ui.dialog.open = open; } assert.equal(asked, 'road/D03,road/D04');
      return 'ok';
    } finally { root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 120000);
})();
