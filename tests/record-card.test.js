// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for every object of the model's structures chosen and changed (P-510): data/record-object's steps for a group's members and
 * for removals, the objects no relationship holds in Struktur, the card (ui/bearbeta/record-card) over a small hand-written model, and
 * a system chosen in Struktur in Bearbeta, renamed, its member let go and the system removed in Ändringar.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const object = D.require('data/record-object');
  const stepText = D.require('data/step-text');
  const guid = (n) => ('0Record' + String(n).padStart(15, '0'));
  const ifc = (lines) => new TextEncoder().encode(['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('r.ifc','2026-12-22T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;']
    .concat(lines.map((l) => l.replace(/\bG(\d+)\b/g, (_m, n) => "'" + guid(n) + "'")), ['ENDSEC;', 'END-ISO-10303-21;']).join('\n'));
  const MODEL = ifc(["#1=IFCPROJECT(G1,$,'P',$,$,$,$,$,$);", '#4=IFCCARTESIANPOINT((0.,0.,0.));', '#5=IFCAXIS2PLACEMENT3D(#4,$,$);', '#6=IFCLOCALPLACEMENT($,#5);',
    "#10=IFCSPACE(G10,$,'101',$,$,#6,$,$,.ELEMENT.,.SPACE.,$);", "#11=IFCSPACE(G11,$,'102',$,$,#6,$,$,.ELEMENT.,.SPACE.,$);", "#12=IFCSPACE(G12,$,'103',$,$,#6,$,$,.ELEMENT.,.SPACE.,$);",
    "#20=IFCZONE(G20,$,'Lgh 1',$,$,'Tv\\X\\E5 rum');", '#21=IFCRELASSIGNSTOGROUP(G21,$,$,$,(#10,#11),$,#20);',
    "#22=IFCGROUP(G22,$,'Urval',$,$);", '#23=IFCRELASSIGNSTOGROUP(G23,$,$,$,(#10,#11,#12),$,#22);', "#24=IFCGROUP(G24,$,'Tom',$,$);",
    "#30=IFCWALLTYPE(G30,$,'Oanv\\X\\E4nd',$,$,$,$,$,$,.STANDARD.);", "#31=IFCMATERIAL('Betong',$,$);", "#32=IFCMATERIAL('Gips',$,$);", '#33=IFCMATERIALLAYER(#32,0.013,$,$,$,$,$);', "#34=IFCMATERIALLAYERSET((#33),'Skiva',$);",
    '#40=IFCCLASSIFICATION($,$,$,\'BSAB\',$,$,$);', "#41=IFCCLASSIFICATIONREFERENCE($,'27','V\\X\\E4ggar',#40,$,$);",
    "#50=IFCGROUP(G50,$,'Klassad',$,$);", '#51=IFCRELASSOCIATESCLASSIFICATION(G51,$,$,$,(#50),#41);',
    "#60=IFCTASK(G60,$,'Resa stomme',$,$,'T1',$,$,$,.F.,$,#61,.CONSTRUCTION.);", "#61=IFCTASKTIME($,$,$,$,$,'2026-01-01T08:00:00','2026-02-01T16:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);",
    "#70=IFCSURFACESTYLE('Yta',.BOTH.,(#71));", '#71=IFCSURFACESTYLESHADING(#72,0.);', '#72=IFCCOLOURRGB($,0.5,0.5,0.5);', "#80=IFCDISTRIBUTIONPORT(G80,$,'Ut',$,$,#6,$,.SOURCE.,.PIPE.,$);", "#81=IFCDISTRIBUTIONPORT(G81,$,'In',$,$,#6,$,$,.PIPE.,$);"]);
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }

  test('record object: a group\'s members changed and a group, a type or a task removed as steps of the core, and what is refused', async (assert) => {
    const file = await stepText.open(MODEL);
    try {
      const near = async (id) => object.near((await file.neighbours([id])).text, id);
      const zone = await near(20); const group = await near(22); const empty = await near(24);
      assert.equal(zone.own.cls, 'IFCZONE');
      assert.deepEqual(object.membersOf(20, zone.users).ids, [10, 11]);
      const z = { id: 20, cls: 'IFCZONE', name: 'Lgh 1', named: true, users: zone.users, ops: [], cut: [] };
      assert.deepEqual(object.memberSteps(z, { add: [12, 10] }).steps, [{ tool: 'set_group', args: { kind: 'zone', name: 'Lgh 1', ids: [12], predefined_type: null, long_name: null } }], 'a zone by its name, without the member it has');
      assert.equal(object.memberSteps(z, { add: [10] }).why, 'members.same');
      assert.equal(object.memberSteps(z, { remove: [10, 11] }).why, 'members.last');
      const same = object.memberSteps(Object.assign({}, z, { named: false }), { remove: [10] });
      assert.deepEqual(same.steps, [{ tool: 'set_group', args: { id: 20, kind: null, name: null, ids: [10], predefined_type: null, long_name: null, remove: true } }], 'a name two zones share: the zone by its id');
      const g = { id: 22, cls: 'IFCGROUP', name: 'Urval', named: true, users: group.users, ops: [], cut: [] };
      const first = object.memberSteps(g, { remove: [10] }).steps[0];
      assert.deepEqual([first.tool, first.args.id, first.args.ids, first.args.remove], ['set_group', 22, [10], true], 'a plain group by its id, so that the step says what is taken out (G372)');
      const ops = [Object.assign({ tool: first.tool }, first.args)];
      assert.deepEqual(object.membersOf(22, group.users, ops).ids, [11, 12], 'the step taken into account');
      assert.equal(object.memberSteps(Object.assign({}, g, { ops }), { remove: [11, 12] }).why, 'members.last', 'the two that are left');
      assert.deepEqual(object.membersOf(22, group.users, ops.concat({ tool: 'set_group', id: 22, ids: [10] })).ids, [11, 12, 10], 'put in again');
      assert.deepEqual(object.memberSteps({ id: 24, cls: 'IFCGROUP', name: 'Tom', named: true, users: empty.users }, { add: [10] }).steps.map((x) => x.args.id), [24], 'an empty group gets its first member');
      // The relationship cut to one member, then the group: the core leaves a relationship of several without its group.
      assert.deepEqual(object.removal({ id: 22, cls: 'IFCGROUP', users: group.users, ops }).steps, [
        { tool: 'set_entity_attributes', args: { id: 23, attributes: { RelatedObjects: [{ ref: 11 }] } } }, { tool: 'delete_elements', args: { ids: [22], confirm: true } }]);
      assert.equal(object.removal({ id: 24, cls: 'IFCGROUP', users: empty.users }).steps.length, 1, 'an empty group at once');
      assert.equal(object.removal({ id: 24, cls: 'IFCGROUP', users: empty.users, objectType: 'DRAWING' }).why, 'drawing');
      const classed = await near(50);
      assert.deepEqual([object.removal({ id: 50, cls: 'IFCGROUP', users: classed.users }).why, object.removal({ id: 50, cls: 'IFCGROUP', users: classed.users }).rel], ['alone', 'IFCRELASSOCIATESCLASSIFICATION']);
      assert.deepEqual(object.removal({ id: 60, cls: 'IFCTASK', users: [] }).steps, [{ tool: 'remove_phase', args: { id: 60, confirm: true } }]);
      assert.equal(object.removal({ id: 9, cls: 'IFCGRID', users: [], placed: true }).why, 'placed');
      assert.equal(object.removal({ id: 31, cls: 'IFCMATERIAL', users: [] }), null, 'no removal the core has not');
      const rec = (id, cls, args) => ({ id, cls, args: args.map((text) => ({ text, from: 0, to: 0 })) });
      assert.equal(object.removal({ id: 30, cls: 'IFCWALLTYPE', users: [rec(9, 'IFCRELDEFINESBYTYPE', ['$', '$', '$', '$', '(#1)', '#30'])] }).why, 'occurrences');
      assert.deepEqual(object.removal({ id: 8, cls: 'IFCOPENINGELEMENT', users: [rec(9, 'IFCRELFILLSELEMENT', ['$', '$', '$', '$', '#8', '#7'])] }).steps[0].args.ids, [8, 7], 'the door with its opening');
      assert.equal(object.connectedTo(3, [rec(9, 'IFCRELCONNECTSPORTS', ['$', '$', '$', '$', '#5', '#3', '$'])]), 5);
    } finally { file.close(); }
    const takeSteps = D.require('ai/write-tools');
    const cs = takeSteps.create('record-steps');
    for (const s of [{ tool: 'delete_elements', args: { ids: [22], confirm: true } }, { tool: 'remove_phase', args: { id: 60, confirm: true } }, { tool: 'set_group', args: { kind: 'zone', name: 'Lgh 1', ids: [12], predefined_type: null, long_name: null } }]) {
      const out = takeSteps.call(cs, s.tool, s.args);
      assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out));
    }
  });

  test('model structure: an empty group, a type and a material nothing uses, a task and a reference stand by themselves, also in a linked file', async (assert) => {
    const ms = D.require('data/model-structure');
    const r = await D.require('data/ifc-step').structures(MODEL);
    const roots = (id) => ms.treeOf(r, id).roots.map((n) => [n.n, n.children.map((c) => c.n)]);
    assert.deepEqual(roots('groups'), [['Klassad', []], ['Tom', []], ['Urval', ['101', '102', '103']]]);
    assert.deepEqual(roots('types'), [['Oanvänd', []]], 'no surface style among the types');
    assert.deepEqual(roots('materials'), [['Betong', []], ['Skiva', ['Gips']]]);
    assert.deepEqual(roots('processes'), [['Resa stomme', []]]);
    assert.deepEqual(roots('classification'), [['BSAB', ['27 Väggar']]]);
    assert.equal(ms.kindsOf(r).flatMap((k) => k.structures).find((x) => x.id === 'types').count, 1);
    const merged = D.require('data/federation').mergeStructures([{ slot: 0, name: 'A', read: r }, { slot: 1, name: 'B', read: r }]);
    assert.deepEqual(ms.treeOf(merged, 'types').roots.map((n) => [n.n, n.children.map((c) => [c.n, c.id])]), [['A', [['Oanvänd', 30]]], ['B', [['Oanvänd', 100000030]]]], 'under its file');
  });

  test('record card: the attributes as fields, what they refer to with the way back, the members and Ta bort as steps', async (assert) => {
    if (typeof document === 'undefined') return 'skipped: no DOM';
    D.require('ui/components');
    const cards = await D.ensure(['ai'], () => D.require('ui/bearbeta/record-card'));
    let kept = [{ id: 12, c: 'IfcSpace' }, { id: 1, c: 'IfcWall' }];
    const steps = []; const chosen = [];
    const names = { 10: '101', 11: '102', 12: '103', 20: 'Lgh 1', 22: 'Urval', 60: 'Resa stomme' };
    const card = cards.create({ ui: { toast: { show() {} } } }, { add: async (tool, args) => { steps.push(Object.assign({ tool }, args)); return { ok: true }; }, ops: () => steps,
      nodeOf: (id) => (names[id] ? { c: id < 20 ? 'IfcSpace' : 'IfcZone', n: names[id] } : null), named: () => true, marked: () => kept,
      accepts: (cls, list) => list.filter((m) => m.c === 'IfcSpace'), choose: (id) => chosen.push(id) });
    document.body.appendChild(card.el);
    const show = async (id) => { card.show({ id, key: 'k', bytes: async () => MODEL }); await waitFor(() => { if (card.state.error) throw new Error(card.state.error); return card.now && card.now.id === id; }, 60000, 'the record #' + id); };
    const q = (sel) => /** @type {any} */ (card.el.querySelector(sel));
    try {
      await show(20);
      assert.equal(q('[data-record-class]').getAttribute('data-record-class'), 'IfcZone');
      assert.deepEqual([q('[data-record-field="Name"]').value, q('[data-record-field="LongName"]').value], ['Lgh 1', 'Två rum']);
      assert.ok(!q('[data-record-field="OwnerHistory"]') && !q('[data-record-field="GlobalId"]'), 'the GlobalId is said, not a field');
      assert.equal(q('[data-record-members]').getAttribute('data-record-members'), '2');
      assert.equal(q('[data-record-members-add]').getAttribute('data-record-members-add'), '1', 'the marked room, not the wall');
      // G371: the same group chosen again after others were marked: the count follows, and what is typed stays.
      q('[data-record-field="LongName"]').value = 'Skrivet'; kept = []; card.show({ id: 20, key: 'k', bytes: async () => MODEL });
      assert.deepEqual([q('[data-record-members-add]').getAttribute('data-record-members-add'), q('[data-record-members-add]').hasAttribute('disabled'), q('[data-record-field="LongName"]').value], ['0', true, 'Skrivet']);
      kept = [{ id: 12, c: 'IfcSpace' }]; card.show({ id: 20, key: 'k', bytes: async () => MODEL });
      assert.deepEqual([q('[data-record-members-add]').getAttribute('data-record-members-add'), q('[data-record-members-add]').hasAttribute('disabled')], ['1', false]);
      q('[data-record-field="LongName"]').value = 'Två rum';
      assert.equal(await card.apply(), false); assert.equal(q('[data-record-error]').textContent, t('element.edit.err.none'));
      q('[data-record-field="LongName"]').value = 'Två rum & kök';
      assert.equal(await card.apply(), true, card.state.error);
      assert.deepEqual(steps.pop(), { tool: 'set_entity_attributes', id: 20, attributes: { LongName: 'Två rum & kök' } });
      assert.equal(await card.members({ add: [12] }), true);
      assert.equal(steps.pop().tool, 'set_group');
      const bare = Array.from(card.el.querySelectorAll('dm-button')).filter((b) => !(b.getAttribute('title') || b.querySelector('button[data-tip]')));
      assert.deepEqual(bare.map((b) => b.outerHTML.slice(0, 120)), [], 'every button has its tip');
      // A plain group: removed in two steps.
      await show(22);
      q('[data-record-remove="group"]').click();
      await waitFor(() => steps.length === 2, 5000, 'the two steps');
      assert.deepEqual(steps.splice(0).map((x) => x.tool), ['set_entity_attributes', 'delete_elements']);
      await show(50);
      assert.ok(q('[data-record-remove-why="alone"]').textContent.includes(t('record.rel.classification')), 'refused with its reason');
      // A task's time opens in the card, its date changed there, and the way back.
      await show(60);
      q('[data-record-refs="TaskTime"] [data-record-ref="61"]').click();
      await waitFor(() => card.now && card.now.id === 61, 10000, 'the task\'s time');
      q('[data-record-field="ScheduleFinish"]').value = '2026-03-01T16:00:00';
      assert.equal(await card.apply(), true, card.state.error);
      assert.deepEqual(steps.pop(), { tool: 'set_entity_attributes', id: 61, attributes: { ScheduleFinish: '2026-03-01T16:00:00' } });
      q('[data-record-back]').click();
      await waitFor(() => card.now && card.now.id === 60, 10000, 'back at the task');
      await show(31);
      assert.equal(q('[data-record-field="Name"]').value, 'Betong');
      assert.ok(!q('[data-record-remove]') && !q('[data-record-flow-along]'), 'no removal of a material');
      // A port's flow for the whole run: the way in the field, and none without one (P-1871).
      steps.splice(0); await show(80); q('[data-record-flow-along]').click(); await waitFor(() => steps.length === 1, 5000, 'the step');
      assert.deepEqual([steps[0].tool, steps[0].port, steps[0].flow_direction, steps[0].along], ['edit_port', 80, 'SOURCE', true]);
      await show(81); q('[data-record-flow-along]').click(); assert.equal(q('[data-record-error]').textContent, t('record.port.flow.none')); assert.equal(steps.length, 1);
      q('[data-record-field="FlowDirection"]').value = 'SINK'; q('[data-record-flow-along]').click(); await waitFor(() => steps.length === 2, 5000, 'the step'); assert.equal(steps[1].flow_direction, 'SINK', 'as chosen in the field');
    } finally { card.destroy(); }
    return 'ok';
  }, 120000);

  test('record card in Bearbeta: a system chosen in Struktur, renamed and removed in Ändringar, and never handed to the element tools', async (assert) => {
    const datasets = D.require('data/datasets');
    const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2, groups: true, name: 'grupp.ifc' });
      const ds = await D.require('io/import').run(new File([text], 'grupp.ifc'), { format: 'model' }, null, 'Grupphus');
      made.push(ds.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store');
      shell.store.set({ selectedId: ds.id });
      shell.activate('rita');
      await waitFor(() => root.querySelector('[data-model-frame] .dm-model-host canvas'), 60000, 'the model drawn');
      const shellEl = /** @type {HTMLElement} */ (root.querySelector('.dm-shell'));
      if (shellEl && shellEl.getAttribute('data-left') === 'closed') /** @type {HTMLElement} */ (root.querySelector('[data-panel-toggle="left"] button') || root.querySelector('[data-panel-toggle="left"]')).click();
      const section = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-left dm-collapsible[data-pane-section="structure"]'), 10000, 'the section Struktur'));
      if (!section.details.open) /** @type {HTMLElement} */ (section.querySelector('summary')).click();
      const choose = /** @type {any} */ (await waitFor(() => { const c = /** @type {any} */ (root.querySelector('[data-model-structure-choose]')); return c && (c.options || []).length ? c : null; }, 30000, 'the structures'));
      choose.value = 'systems';
      choose.dispatchEvent(new Event('change'));
      const row = await waitFor(() => Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')).find((b) => /Stomme/.test(b.textContent || '')), 10000, 'the system');
      /** @type {HTMLElement} */ (row).click();
      const card = await waitFor(() => { const c = root.querySelector('.dm-right [data-record-card]'); return c && /^\d+$/.test(c.getAttribute('data-record-card') || '') ? c : null; }, 60000, 'the card');
      assert.equal(card.querySelector('[data-record-members]').getAttribute('data-record-members'), '2', 'its two walls');
      assert.ok(!root.querySelector('.dm-right [data-model-similar]:not([hidden])'), 'no Välj lika for a system');
      // A new version of the model, as after Godkänn: the system stays chosen, its row marked and its walls in sight (G530).
      const rowNow = (re) => Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')).find((b) => re.test(b.textContent || ''));
      assert.equal(rowNow(/Stomme/).getAttribute('aria-selected'), 'true', 'the row marked');
      const old = rowNow(/Stomme/); const stamp = () => (shell.store.get().datasets.find((d) => d.id === ds.id) || {}).updatedAt; const before = stamp(); await new Promise((r) => setTimeout(r, 1100));
      const other = shell.store.get().datasets.find((d) => d.id === ds.id); await datasets.updateMeta(ds.id, { source: Object.assign({}, other.source, { note: 'ny version' }) }); await datasets.save(ds.id);
      await waitFor(() => stamp() !== before && rowNow(/Stomme/) && rowNow(/Stomme/) !== old, 60000, 'the tree read anew');
      await waitFor(() => rowNow(/Stomme/) && rowNow(/Stomme/).getAttribute('aria-selected') === 'true' && rowNow(/Vägg/), 20000, 'the system still marked, with its walls');
      const card2 = await waitFor(() => root.querySelector('.dm-right [data-record-card] [data-record-field="Name"]') && root.querySelector('.dm-right [data-record-card]'), 20000, 'its card');
      const name = /** @type {any} */ (card2.querySelector('[data-record-field="Name"]'));
      name.value = 'Bärande stomme';
      /** @type {HTMLElement} */ (card2.querySelector('[data-record-apply]')).click();
      await waitFor(() => root.querySelectorAll('[data-ai-changes] li').length === 1, 20000, 'the step in Ändringar');
      const again = await waitFor(() => root.querySelector('.dm-right [data-record-card] [data-record-remove="group"]'), 10000, 'the card stays');
      /** @type {HTMLElement} */ (again).click();
      await waitFor(() => root.querySelectorAll('[data-ai-changes] li').length === 3, 20000, 'the removal\'s two steps');
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 240000);
})();
