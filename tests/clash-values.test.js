// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for what a merge and a sending say in the app: a conflict about one value says the three values, in the app's words for the property, with
 * numbers and units in the person's language, in Dela, Jämför versioner, the version's message, the server's own list and the answer to an AI;
 * Dela and Hantera keep their place when they are drawn again and the receipt stays in sight; a message that only repeats a receipt in sight is
 * not shown; and a program's own name is whole, or cut between two words.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t, formatNumber } = D.require('ui/i18n');
  const ifcMerge = D.require('data/ifc-merge');
  const words = D.require('ui/thing-words');
  const enc = new TextEncoder();
  const g = (/** @type {string} */ n) => '1ClashValues' + n.padStart(10, '0');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  /** @param {() => any} fn @param {number} ms @param {string} label */
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(25); } }
  const side = t('cde.merge.side.theirs', { latest: '3' });
  /** A room's inner wall with a property set and its quantities, lengths in millimetres. @param {Record<string, string>} [o] */
  const model = (o = {}) => `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('m.ifc','2026-12-01T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4X3_ADD2'));\nENDSEC;\nDATA;\n${[
    `#1=IFCPROJECT('${g('1')}',$,'Projekt',$,$,$,$,$,#3);`, '#2=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#3=IFCUNITASSIGNMENT((#2,#4));', '#4=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);', '#5=IFCSIUNIT(*,.LENGTHUNIT.,.CENTI.,.METRE.);',
    `#10=IFCWALL('${g('10')}',$,'I1-Bathroom',${o.note || "'V\\X2\\00E4\\X0\\gg'"},$,$,$,$,$);`,
    `#20=IFCPROPERTYSINGLEVALUE('FireRating',$,${o.fire || "IFCLABEL('EI 30')"},$);`, `#21=IFCPROPERTYSINGLEVALUE('IsExternal',$,${o.outer || 'IFCLOGICAL(.U.)'},$);`, `#22=IFCPROPERTYSINGLEVALUE('Egen faktor',$,${o.real || 'IFCREAL(0.5)'},$);`,
    `#23=IFCPROPERTYSINGLEVALUE('Egen bredd',$,${o.length || 'IFCPOSITIVELENGTHMEASURE(1200.)'},$);`, `#24=IFCPROPERTYENUMERATEDVALUE('Status',$,${o.status || "(IFCLABEL('NEW'))"},$);`, `#25=IFCPROPERTYSINGLEVALUE('Egen fog',$,${o.joint || 'IFCLENGTHMEASURE(1.)'},#5);`,
    `#30=IFCPROPERTYSET('${g('30')}',$,'Pset_WallCommon',$,(#20,#21,#22,#23,#24,#25));`, `#31=IFCRELDEFINESBYPROPERTIES('${g('31')}',$,$,$,(#10),#30);`,
    `#40=IFCQUANTITYAREA('NetSideArea',$,$,${o.area || '10.'},$);`, `#41=IFCELEMENTQUANTITY('${g('41')}',$,'Qto_WallBaseQuantities',$,$,(#40));`, `#42=IFCRELDEFINESBYPROPERTIES('${g('42')}',$,$,$,(#10),#41);`,
  ].join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
  /** The same with a shape on the wall, which a file needs to be taken in as a model. @param {string} text */
  const shaped = (text) => text.replace(/(#10=IFCWALL\(.*?),\$,\$,\$,\$,\$\);/, '$1,$,#51,#58,$,$);').replace('\nENDSEC;\nEND-ISO', `\n${['#50=IFCCARTESIANPOINT((0.,0.,0.));', '#51=IFCLOCALPLACEMENT($,#52);', '#52=IFCAXIS2PLACEMENT3D(#50,$,$);', "#53=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,#52,$);",
    '#54=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,1000.,200.);', '#55=IFCDIRECTION((0.,0.,1.));', '#56=IFCEXTRUDEDAREASOLID(#54,#52,#55,2500.);', "#57=IFCSHAPEREPRESENTATION(#53,'Body','SweptSolid',(#56));", '#58=IFCPRODUCTDEFINITIONSHAPE($,$,(#57));'].join('\n')}\nENDSEC;\nEND-ISO`);
  const conflictsOf = async (/** @type {Record<string, string>} */ ours, /** @type {Record<string, string>} */ theirs) => {
    const got = await ifcMerge.merge(enc.encode(model()), enc.encode(model(ours)), enc.encode(model(theirs)), {}); if (got.ok) throw new Error('no conflict');
    return ifcMerge.details(got.conflicts, { versionIndex: 3 });
  };
  const line = (/** @type {string} */ name, /** @type {string} */ base, /** @type {string} */ ours, /** @type {string} */ theirs) => t('cde.merge.value', { what: t('cde.merge.value.on', { name, element: 'I1-Bathroom' }), base, ours, theirs, side });
  /** Each kind of value: what stands in the file on the three sides, and what is said. @type {Array<[string, string, string, string, string, string, string]>} */
  const KINDS = [
    ['fire', "IFCLABEL('EI 90')", "IFCLABEL('EI 60')", t('ifcvalue.FireRating'), 'EI 30', 'EI 90', 'EI 60'],
    ['outer', 'IFCBOOLEAN(.T.)', 'IFCBOOLEAN(.F.)', t('ifcvalue.IsExternal'), t('cde.merge.value.unknown'), t('common.yes').toLowerCase(), t('common.no').toLowerCase()],
    ['real', 'IFCREAL(0.75)', 'IFCINTEGER(2)', 'Egen faktor', formatNumber(0.5), formatNumber(0.75), '2'],
    ['length', 'IFCPOSITIVELENGTHMEASURE(1450.5)', '$', 'Egen bredd', formatNumber(1200) + ' mm', formatNumber(1450.5) + ' mm', t('cde.merge.value.none')],
    ['joint', 'IFCLENGTHMEASURE(1.0000001)', 'IFCLENGTHMEASURE(2.)', 'Egen fog', '1 cm', formatNumber(1.0000001) + ' cm', '2 cm'],
    ['area', '12.5', '11.', t('ifcvalue.NetSideArea') === 'ifcvalue.NetSideArea' ? 'NetSideArea' : t('ifcvalue.NetSideArea'), '10 m²', formatNumber(12.5) + ' m²', '11 m²'],
  ];

  test('clash values: a conflict about one value says the property in the app\'s words, what it says it of and the three values, whatever kind of value it is', async (assert) => {
    await D.ensure(['cde', 'dela', 'bearbeta']); const { mergeView } = D.require('ui/share/cde-send'); const list = D.require('ui/bearbeta/conflict-list');
    for (const [key, ours, theirs, name, a, b, c] of KINDS) {
      const details = await conflictsOf({ [key]: ours }, { [key]: theirs }); assert.equal(details.length, 1, key + ': ' + JSON.stringify(details.map((/** @type {any} */ x) => x.key)));
      const box = mergeView({ state: 'conflicts', details }, { theirs: side, done: '', failed: '', title: 'x', hint: '', fileHint: '' }); const said = (/** @type {any} */ (box.querySelector('[data-cde-merge-conflict]'))).textContent;
      assert.equal(said, line(name, a, b, c), key + ' in Dela'); assert.ok(!/IFC|\$|#/.test(said), said);
      const drawn = list.create({ id: 'none' }, {}, { pick() {}, apply() {}, redraw() {} }).draw(details, { picks: {}, joining: false, can: () => true });
      assert.equal(drawn.querySelector('[data-compare-clash] span').textContent, t('work.clash.row', { what: name, base: a, ours: b, theirs: c }), key + ' in Jämför versioner');
    }
    // A fixed value of the standard, in a list with one entry.
    const [status] = await conflictsOf({ status: "(IFCLABEL('EXISTING'))" }, { status: "(IFCLABEL('DEMOLISH'))" }); const got = words.valuesOf(status);
    assert.ok(got && [got.base, got.ours, got.theirs].every((x) => x && !/IFC|[A-Z]{3}|\(/.test(x)) && got.ours !== got.theirs, JSON.stringify(got));
    // An attribute of the thing itself, with the file's codes for letters.
    const [note] = await conflictsOf({ note: "'M\\X2\\00F6\\X0\\ssa'" }, { note: '$' }); assert.deepEqual(words.valuesOf(note), { base: 'Vägg', ours: 'Mössa', theirs: t('cde.merge.value.none') });
    // A record, a reference and a file's header are no values.
    assert.deepEqual([{ base: '#1', ours: '#2', theirs: '#3' }, { base: '(1.,2.)', ours: '(1.,3.)', theirs: '(1.,4.)' }, { base: "IFCMATERIAL('Tr')", ours: null, theirs: '$' }].map((x) => words.valuesOf(Object.assign({ attribute: 'X', kind: 'attribute', entity: 'IFCWALL' }, x))), [null, null, null]);
    return 'ok';
  }, 60000);

  test('clash values: brief says a typed value and not its type, and the server\'s own rows say the values with the thing and the unit', async (assert) => {
    assert.deepEqual(["IFCLABEL('EI 90')", 'IFCBOOLEAN(.T.)', 'IFCREAL(2.5)', "IFCMATERIAL('Gran')"].map(words.brief), ['EI 90', t('common.yes').toLowerCase(), formatNumber(2.5), 'IFCMATERIAL']);
    const L = (/** @type {any} */ value, type = 'IfcLabel') => ({ type, value }); const M = 'IfcPositiveLengthMeasure';
    const rows = [{ key: '#20.NominalValue', step_id: 20, attribute: 'NominalValue', op: 'set', base: L('EI 30'), ours: L('EI 90'), theirs: L('EI 60') }, { key: '#23.NominalValue', step_id: 23, attribute: 'NominalValue', op: 'set', base: L(1200, M), ours: L(1450, M), theirs: null }];
    const labels = await words.readLabels(enc.encode(model()), rows); const said = rows.map((x) => words.valueLine(x, side, words.labelOf(x, labels, rows), words.thingOn(x, labels)));
    assert.deepEqual(said, [line(t('ifcvalue.FireRating'), 'EI 30', 'EI 90', 'EI 60'), line('Egen bredd', formatNumber(1200) + ' mm', formatNumber(1450) + ' mm', t('cde.merge.value.none'))]);
    await D.ensure(['cde', 'dela']); const told = await D.require('ui/share/proposal-clash').read({ conflicts: rows.map((x) => x.key), conflictDetails: rows, merge: { latestVersionIndex: 3 } }, async () => enc.encode(model()));
    assert.ok(told.lines[0].includes('I1-Bathroom') && /EI 30.*EI 60.*EI 90/.test(told.lines[0]) && told.lines[1].includes(' mm'), told.lines.join(' / '));
    return 'ok';
  }, 60000);

  test('clash values: the unit is the one the base was written in, also when the base was handed over and the model here has another (P-3142)', async (assert) => {
    const datasets = D.require('data/datasets'); const here = (/** @type {string} */ v) => shaped(model({ length: v })).replace("#2=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);", "#2=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);");
    const d = await D.require('io/import').run(new File([here('IFCPOSITIVELENGTHMEASURE(1450.)')], 'enhet.ifc'), { format: 'model' }, null, 'Enheten');
    try {
      for (const transfer of [true, false]) {
        const got = await ifcMerge.mergeModel(d.id, enc.encode(shaped(model())), enc.encode(shaped(model({ length: 'IFCPOSITIVELENGTHMEASURE(1300.)' }))), { transfer }); assert.ok(!got.ok, 'a conflict');
        const row = ifcMerge.details(got.conflicts, { versionIndex: 3 }).find((/** @type {any} */ x) => x.record === 'Egen bredd'); assert.ok(row, 'the width'); assert.equal(row.unit, 'mm', 'handed over: ' + transfer);
      }
    } finally { await datasets.remove(d.id); }
    return 'ok';
  }, 60000);

  test('clash values: a model that is not the document\'s working copy names the records it says the same of, and no others; nothing is fetched (P-3143)', async (assert) => {
    const L = (/** @type {any} */ value, type = 'IfcLabel') => ({ type, value }); const rows = [
      { key: '#20.NominalValue', step_id: 20, attribute: 'NominalValue', op: 'set', base: L('EI 30'), ours: L('EI 90'), theirs: L('EI 60'), guid: null },
      { key: '#10.Name', step_id: 10, attribute: 'Name', op: 'set', base: 'A', ours: 'En annan vägg', theirs: 'B', guid: null },
      { key: g('10') + '.Description', step_id: 10, attribute: 'Description', op: 'set', base: 'A', ours: 'C', theirs: 'B', guid: g('10'), path: '' }];
    const file = enc.encode(shaped(model({ fire: "IFCLABEL('EI 90')" }))); const labels = await words.readLabels(file, [rows[0]], true); const wrong = await words.readLabels(file, [rows[1]], true); const own = await words.readLabels(file, [rows[2]], true);
    assert.deepEqual([words.valueLine(rows[0], side, words.labelOf(rows[0], labels, rows), words.thingOn(rows[0], labels)), words.conflictName(rows[1], words.labelOf(rows[1], wrong, rows)), own.has(10)], [line(t('ifcvalue.FireRating'), 'EI 30', 'EI 90', 'EI 60'), '#10.Name', true]);

    const datasets = D.require('data/datasets'); const basic = D.require('ui/basic'); const overlays = D.require('ui/overlays'); await D.ensure(['cde', 'dela', 'share']);
    const d = await D.require('io/import').run(new File([file], 'fristaende.ifc'), { format: 'model' }, null, 'Fristående'); const meta = await datasets.get(d.id); const asked = /** @type {string[]} */ ([]); const real = globalThis.fetch;
    const panel = D.require('ui/share/cde-send').create({ ui: { button: basic.button, toast: overlays.toast, dialog: {} }, shell: { log() {}, activate() {} }, services: { exporter: D.require('io/export'), files: D.require('platform/files') }, store: { get: () => ({ datasets: [] }), set() {} } }, { dataset: () => meta });
    document.body.append(panel.el); globalThis.fetch = /** @type {any} */ (async (/** @type {any} */ u, /** @type {any} */ i) => { if (/^https?:/.test(String((u && u.url) || u))) asked.push(String(u)); return real(u, i); });
    try {
      const connector = { id: 'none', name: 'Servern', baseUrl: 'https://cde.example', family: { type: 'opencde' }, auth: { type: 'none' } }; panel.state.connectors = [connector]; panel.state.connector = connector;
      panel.state.conflict = { keys: [rows[0].key, rows[1].key], details: [rows[0], rows[1]], merge: { latestVersionIndex: 3 }, documentId: 'ett annat', datasetId: d.id, commit: null, sent: null }; panel.render();
      const said = () => /** @type {any} */ (panel.el.querySelector('[data-cde-conflicts]')).textContent; await waitFor(() => said().includes(line(t('ifcvalue.FireRating'), 'EI 30', 'EI 90', 'EI 60')), 10000, 'the names: ' + said());
      assert.ok(said().includes('#10.Name') && !said().includes('I1-Bathroom, '), said()); assert.ok(!panel.el.querySelector('[data-cde-merge-pick]'), 'nothing to choose, as before'); assert.deepEqual(asked, [], 'nothing fetched');
    } finally { globalThis.fetch = real; panel.el.remove(); if (panel.destroy) panel.destroy(); await datasets.remove(d.id); }
    return 'ok';
  }, 60000);

  test('clash values: the version\'s message says which value was chosen and which was not, one line for each value', async (assert) => {
    await D.ensure(['dela']); const { noteOf, choiceList } = D.require('ui/share/conflict-groups');
    const details = await conflictsOf({ fire: "IFCLABEL('EI 90')", real: 'IFCREAL(1.)' }, { fire: "IFCLABEL('EI 60')", real: 'IFCREAL(2.)' }); assert.equal(details.length, 2);
    const key = (/** @type {string} */ record) => String(details.find((/** @type {any} */ x) => x.record === record).key); const what = (/** @type {string} */ name) => t('cde.merge.value.on', { name, element: 'I1-Bathroom' });
    const fire = { name: what(t('ifcvalue.FireRating')), ours: 'EI 90', theirs: 'EI 60', side }; const real = { name: what('Egen faktor'), ours: '1', theirs: '2', side }; const head = t('cde.merge.said', { side });
    assert.equal(noteOf(details, { [key('FireRating')]: 'ours', [key('Egen faktor')]: 'theirs' }, side), [head, t('cde.merge.said.cause.ours', fire), t('cde.merge.said.cause.theirs', real)].join('\n'));
    assert.equal(noteOf(details, { [key('FireRating')]: 'theirs' }, side), [head, t('cde.merge.said.cause.theirs', fire)].join('\n'), 'nothing of the one left open');
    const box = document.createElement('div'); box.append(...choiceList(details, {}, () => 'x', () => true, { row: 'data-row', theirs: side }).rows); assert.ok(/** @type {any} */ (box.querySelector('[data-cde-merge-element] details')).open, 'the values stand unfolded');
    return 'ok';
  }, 60000);

  test('clash values: a door that both only made wider is asked about by its two widths, not as a place and a form, in Dela and in the version\'s message (P-3141)', async (assert) => {
    await D.ensure(['dela']); const { noteOf, choiceList, groupsOf } = D.require('ui/share/conflict-groups'); const { ifcText } = D.require('tests/fixtures/ifc'); const plain = ifcText({ walls: 2, name: 'dorr.ifc' });
    const of = async (/** @type {string} */ one, /** @type {string} */ two) => { const change = (/** @type {string} */ to) => { const out = plain.replace("'D1',2100.,900.,", to); assert.ok(out !== plain, 'the door in the house'); return enc.encode(out); }; const got = await ifcMerge.merge(enc.encode(plain), change(one), change(two), {}); assert.ok(!got.ok, 'a conflict'); return ifcMerge.details(got.conflicts, { versionIndex: 3 }); };
    const said = (/** @type {any[]} */ list) => { const box = document.createElement('div'); box.append(...choiceList(list, {}, (x) => words.valueLine(x, side), () => true, { row: 'data-row', theirs: side }).rows); return box; };
    const n = (/** @type {number} */ x) => formatNumber(x) + ' mm'; const wide = await of("'D1',2100.,1100.,", "'D1',2100.,1000.,"); assert.equal(wide.length, 1, JSON.stringify(wide)); const what = 'Dörr 1, ' + t('record.attr.OverallWidth');
    const row = said(wide); assert.equal(row.querySelectorAll('dm-select').length, 1); assert.ok(!row.querySelector('details'), 'one row'); assert.equal(/** @type {any} */ (row.querySelector('[data-row] span')).textContent, t('cde.merge.value', { what, base: n(900), ours: n(1100), theirs: n(1000), side }));
    assert.equal(noteOf(wide, { '*': 'ours' }, side), [t('cde.merge.said', { side }), t('cde.merge.said.cause.ours', { name: what, ours: n(1100), theirs: n(1000), side })].join('\n'));
    const both = await of("'D1',2200.,1100.,", "'D1',2000.,1000.,"); assert.equal(both.length, 2, JSON.stringify(both)); const text = String(said(both).textContent); assert.equal(groupsOf(both).length, 1, 'one door, one row');
    assert.ok(text.includes(t('cde.merge.group.about', { n: 2, list: both.map((x) => D.inline(t('record.attr.' + x.attribute))).join(', ') })) && !text.includes(t('cde.merge.ask.changed')), text);
    assert.ok(!/ 1 /.test(t('cde.merge.group.rows', { n: 1 })), t('cde.merge.group.rows', { n: 1 })); return 'ok';
  }, 60000);

  test('clash values: a message moves off the receipt of what was sent, as off a button (P-3141)', async (assert) => {
    const { toast } = D.require('ui/overlays'); document.querySelectorAll('.dm-toast').forEach((x) => x.remove()); const center = document.createElement('main'); center.className = 'dm-center'; center.style.cssText = 'position:absolute; inset:0; background:var(--dm-bg);';
    const shell = document.createElement('div'); shell.className = 'dm-shell'; shell.style.cssText = 'position:fixed; inset:0; display:block; z-index:1;'; shell.append(center); document.body.prepend(shell); const el = toast.show('Namnen behålls.', { kind: 'info', timeout: 0, action: { label: 'Ändra', onClick() {} } });
    try {
      const at = el.getBoundingClientRect(); const receipt = document.createElement('p'); receipt.setAttribute('data-cde-done', ''); receipt.textContent = 'Uppladdad som version 3'; receipt.style.cssText = `position:absolute; margin:0; left:8px; right:8px; top:${Math.round(at.top)}px; height:40px;`; center.append(receipt);
      const apart = () => { const a = el.getBoundingClientRect(); const b = receipt.getBoundingClientRect(); return a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left; }; await waitFor(apart, 3000, 'the message off the receipt'); assert.ok(el.isConnected && el.getBoundingClientRect().top >= 0, 'it stands, in the window');
    } finally { el.remove(); shell.remove(); }
    return 'ok';
  }, 20000);

  /** The app in a window of its own size, on a mode and a dataset. @param {(o: any) => Promise<void>} fn */
  async function inApp(fn) {
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:100vw; height:600px; z-index:5;'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root); const datasets = D.require('data/datasets'); let table = /** @type {any} */ (null);
    try {
      table = await datasets.create({ name: 'Platsen', columns: [{ name: 'a', type: 'integer' }], rows: [[1]] }); await shell.reloadDatasets(); shell.store.set({ selectedId: table.id });
      await fn({ root, shell, datasets, table, again: async () => { await datasets.updateMeta(table.id, { description: 'Ny ' + performance.now() }); await shell.reloadDatasets(); } });
    } finally { history.replaceState(null, '', location.pathname + location.search); if (shell.destroy) shell.destroy(); root.remove(); if (table) await datasets.remove(table.id).catch(() => {}); }
  }

  test('clash values: Dela keeps the receipt where it stood when the dataset has changed and the page is drawn again, and lets go when the person scrolls', async (assert) => {
    await inApp(async ({ root, shell, again }) => {
      shell.store.set({ delaTab: 'cde' }); shell.activate('dela'); const mode = await waitFor(() => { const m = shell.modes.get('dela'); return m && m.cdePanel && root.querySelector('.dm-center').contains(m.cdePanel.el) ? m : null; }, 10000, 'Till CDE');
      await wait(300); const center = /** @type {HTMLElement} */ (root.querySelector('.dm-center')); const receipt = () => /** @type {any} */ (center.querySelector('[data-cde-done]'));
      // A panel tall enough to be scrolled to its foot, as with a server chosen.
      const card = mode.cdePanel.el; card.style.paddingTop = '1200px'; const panel = mode.cdePanel; const drawIt = panel.render;
      panel.render = () => { drawIt(); const p = document.createElement('p'); p.setAttribute('data-cde-done', ''); p.textContent = 'Platsen är uppladdad som version 3'; card.append(p); }; panel.render(); receipt().scrollIntoView({ block: 'center' });
      const at = Math.round(receipt().getBoundingClientRect().top); assert.ok(center.scrollTop > 200, 'scrolled: ' + center.scrollTop); const was = card.parentElement;
      await again(); await waitFor(() => card.parentElement && card.parentElement !== was, 5000, 'drawn again'); await wait(400);
      assert.ok(Math.abs(receipt().getBoundingClientRect().top - at) <= 2, `the receipt stands at ${receipt().getBoundingClientRect().top}, not ${at}`);
      center.scrollTop -= 300; const top = center.scrollTop; await wait(200); assert.ok(Math.abs(center.scrollTop - top) <= 1, 'the person\'s own scrolling holds');
    });
    return 'ok';
  }, 60000);

  test('clash values: Hantera keeps the card the person works in where it stands when a card over it comes later or grows', async (assert) => {
    await inApp(async ({ root, shell, again, table, datasets }) => {
      await datasets.updateMeta(table.id, { source: { kind: 'file', cde: { connectorId: 'none', connectorName: 'x', host: 'tests', projectId: 'p', projectName: 'P', kind: 'document', documentId: 'd', versionIndex: 2, fetchedAt: new Date().toISOString() } } }); await shell.reloadDatasets();
      shell.activate('hantera'); const card = () => /** @type {any} */ (root.querySelector('.dm-center [data-card="cde"]')); const first = await waitFor(card, 10000, 'the card'); await wait(300);
      const body = () => /** @type {HTMLElement} */ (root.querySelector('.dm-center .dm-view-body')); const foot = document.createElement('div'); foot.style.cssText = 'flex: none; height: 1500px'; body().firstElementChild.append(foot); first.scrollIntoView({ block: 'start' });
      const at = Math.round(card().getBoundingClientRect().top); assert.ok(body().scrollTop > 50, 'scrolled: ' + body().scrollTop);
      await again(); await waitFor(() => card() && card() !== first, 5000, 'drawn again'); const now = body().firstElementChild; const tail = document.createElement('div'); tail.style.cssText = 'flex: none; height: 1500px'; now.append(tail);
      const late = document.createElement('div'); late.style.cssText = 'flex: none; height: 180px'; now.prepend(late); await wait(300);
      assert.ok(Math.abs(card().getBoundingClientRect().top - at) <= 2, `the card stands at ${card().getBoundingClientRect().top}, not ${at}`);
    });
    return 'ok';
  }, 60000);

  test('clash values: a message that only says what a receipt in sight says is not shown, and is when the receipt is out of sight or says something else', async (assert) => {
    const { toast } = D.require('ui/overlays'); const box = document.createElement('div'); box.style.cssText = 'position:fixed; left:0; top:0; width:300px; height:100px; overflow:auto;'; const receipt = document.createElement('p'); receipt.textContent = 'Sänt som version 3'; box.append(receipt); document.body.append(box);
    const shown = () => Array.from(document.querySelectorAll('.dm-toast-text')).filter((x) => x.textContent === 'Sänt som version 3').length;
    try {
      toast.show('Sänt som version 3', { kind: 'ok', seenIn: receipt }); assert.equal(shown(), 0, 'it stands in the receipt');
      receipt.style.marginTop = '900px'; toast.show('Sänt som version 3', { kind: 'ok', seenIn: receipt }); assert.equal(shown(), 1, 'scrolled out of its box'); toast.clearPassing && document.querySelectorAll('.dm-toast').forEach((x) => x.remove());
      receipt.style.marginTop = ''; receipt.textContent = 'Något annat'; toast.show('Sänt som version 3', { kind: 'ok', seenIn: receipt }); assert.equal(shown(), 1, 'other words'); document.querySelectorAll('.dm-toast').forEach((x) => x.remove());
      toast.show('Sänt som version 3', { kind: 'ok', seenIn: null }); assert.equal(shown(), 1, 'no receipt');
    } finally { box.remove(); document.querySelectorAll('.dm-toast').forEach((x) => x.remove()); }
    return 'ok';
  }, 20000);

  test('clash values: a program\'s own name is told whole, and one that is too long ends between two words', async (assert) => {
    const { atWord } = D.require('platform/text'); const name = 'AI agent, Building logbook and reuse specialist (dataspatium.py)'; assert.equal(atWord(name, 100), name);
    assert.deepEqual([atWord('Loggbok och återbruk för huset', 20), atWord('Loggbok och återbruk', 20), atWord('x'.repeat(30), 10)], ['Loggbok och…', 'Loggbok och återbruk', 'x'.repeat(9) + '…']);
    const { clientOf } = D.require('api/remote'); assert.equal(clientOf({ name }).name, name); const long = clientOf({ name: ('Ett mycket långt namn ').repeat(20) }).name; assert.ok(long.length <= 100 && /(Ett|mycket|långt|namn)…$/.test(long), long);
    return 'ok';
  }, 20000);
})();
