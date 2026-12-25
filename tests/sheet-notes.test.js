// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the lists on a model's sheets (P-842; viz/sheet-notes, data/model-drawings, ui/viz/drawing-lists): where the keynotes stand and
 * how they are numbered, the document's revisions read from the model and joined with those written for the sheet, the lists in
 * the column with the PDF's structure, the drawings on one sheet sharing one legend, the marks in IFC, and the form.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const h = D.require('ui/base').h;
  const PLAN = { kind: 'plan', storey: 'Plan 1' }; const A = { kind: 'section', id: 'A', axis: 'y' };
  const DOCS = [
    "#99001=IFCDOCUMENTINFORMATION('A-1','Plan 1','Bygglov',$,$,$,'SHEET','A',$,$,'2026-01-10T10:00:00',$,$,$,$,$,.REVISION.);",
    "#99002=IFCDOCUMENTINFORMATION('A-1','Plan 1','Ny d\\X2\\00F6\\X0\\rr mot norr',$,$,$,'SHEET','B',$,$,$,'2026-03-02T10:00:00',$,$,$,$,.FINAL.);",
    "#99003=IFCDOCUMENTINFORMATION('A-1-0','Plan 1','F\\X2\\00F6\\X0\\rhandskopia',$,$,$,'SHEET','0',$,$,'2025-12-01',$,$,$,$,$,.DRAFT.);",
    "#99004=IFCDOCUMENTINFORMATION('K-9','Annat','Inte denna',$,$,$,'SHEET','C',$,$,$,'2026-05-01',$,$,$,$,.FINAL.);",
    "#99005=IFCDOCUMENTINFORMATIONRELATIONSHIP($,$,#99001,(#99003),'REVISION');",
    "#99006=IFCDOCUMENTINFORMATIONRELATIONSHIP($,$,#99001,(#99004),'REFERENCE');",
  ].join('\n');

  test('sheet notes: a number per word, the marks clear of one another and of what is written, one at least of each', async (assert) => {
    const notes = await D.ensure(['kontrollera'], () => D.require('viz/sheet-notes'));
    const wall = (id, x0, y0, x1, y1) => ({ id, segs: [x0, y0, x1, y1, x1, y1, x1, y1 + 0.01] });
    const words = { 1: 'Vägg 10', 2: 'Vägg 2', 3: 'Vägg 10', 4: 'Vägg 10', 5: '' };
    const keyOf = (id) => ({ text: words[id], element: 'g' + id });
    const elements = [wall(1, 0, 0, 10, 0), wall(2, 0, 8, 6, 8), wall(3, 0, 1, 4, 1), wall(4, 20, 0, 20, 5), wall(5, 0, 3, 3, 3), wall(6, 0, 4, 3, 4)];
    const got = notes.marksOf(elements, (id) => (words[id] === undefined ? null : keyOf(id)), { scale: 100 });
    assert.deepEqual(got.list, [{ n: 1, text: 'Vägg 2' }, { n: 2, text: 'Vägg 10' }], 'in the words\' order, the numbers as numbers, nothing without a word');
    assert.deepEqual(got.marks.map((m) => [m.n, m.element]), [[1, 'g2'], [2, 'g1'], [2, 'g4']], 'the longest of each, and one more where it is more than 60 mm away');
    assert.deepEqual(got.marks[0].to, [3, 8], 'to the middle of its line');
    const mm = (m) => [m.at[0] * 10, m.at[1] * 10];
    assert.ok(got.marks.every((a, i) => got.marks.every((b, j) => i >= j || Math.hypot(mm(a)[0] - mm(b)[0], mm(a)[1] - mm(b)[1]) > 2 * notes.RADIUS)), JSON.stringify(got.marks));
    // Above and below the line are taken near it: the mark goes further out; with everything taken it is still there.
    const near = notes.marksOf([wall(2, 0, 8, 6, 8)], keyOf, { scale: 100, taken: [[0, -92, 60, -68]] }).marks[0];
    assert.ok(Math.abs(near.at[1] - 8) * 10 > 12, 'clear of what is written: ' + JSON.stringify(near));
    assert.equal(notes.marksOf([wall(2, 0, 8, 6, 8)], keyOf, { scale: 100, taken: [[-1000, -1000, 1000, 1000]] }).marks.length, 1);
    assert.deepEqual(notes.marksOf(elements, keyOf, { scale: 100, box: [-1, 7, 8, 9] }).list.map((x) => x.text), ['Vägg 2'], 'only what lies in the part shown');
    const own = notes.marksOfNotes([{ text: 'Brandtätas', at: [1, 1], to: [2, 2] }, { text: 'Rivs', at: [3, 3] }, { text: 'Brandtätas', at: [5, 5] }], { scale: 100 });
    assert.deepEqual([own.marks.map((m) => m.n), own.list.map((x) => x.text)], [[1, 2, 1], ['Brandtätas', 'Rivs']], 'the same text has the same number');
    // In IFC the words in full, with the leader from the circle's edge.
    const [label] = notes.labelsOf(got.marks, 100, 1, () => [1, 1], (p) => [p[0], p[1], 0]);
    assert.ok(label.text === '1: Vägg 2' && label.element === 'g2' && label.leader.length === 2 && Math.abs(Math.hypot(label.leader[0][0] - label.position[0], label.leader[0][1] - label.position[1]) - 0.23) < 0.002, JSON.stringify(label));
    return 'ok';
  });

  test('sheet notes: the lists of a drawing are checked, belong to the drawing or to its sheet, and the revisions come newest first', (assert) => {
    const m = D.require('data/model-drawings'); const read = (d) => m.normalise({ drawings: [d] }, ['Plan 1']).drawings[0];
    const d = read({ ...PLAN, keynotes: 'type', legend: true, revisions: { rows: [{ revision: 'C', date: '2026-04-01', text: 'Nytt fönster', extra: 1 }, {}] }, also: [{ ...A, keynotes: 'x', legend: 'yes', revisions: { rows: [] } }] });
    assert.deepEqual([d.keynotes, d.legend, d.revisions], ['type', true, { rows: [{ revision: 'C', date: '2026-04-01', text: 'Nytt fönster' }] }]);
    assert.ok(!('keynotes' in d.also[0]) && !('legend' in d.also[0]) && !('revisions' in d.also[0]), JSON.stringify(d.also[0]));
    const turned = m.lead(d, d.also[0]); assert.ok(turned.revisions && !turned.also[0].revisions && turned.also[0].keynotes === 'type', 'the table is the sheet\'s, the keynotes the drawing\'s');
    const docs = [{ id: 1, identification: 'A-1', revision: 'A', date: '2026-01-10', text: 'Bygglov', status: 'FINAL', related: [3], earlier: [] }, { id: 2, identification: 'A-1', revision: 'B', date: '2026-03-02', text: '', status: 'DRAFT', related: [], earlier: [] }, { id: 3, identification: 'A-0', revision: '0', date: '', text: '', related: [1] }, { id: 4, identification: 'K', revision: 'Z', date: '', text: '', related: [] }];
    const rows = m.revisionRows(docs, 'A-1', [{ revision: 'b', date: '', text: 'Ny dörr' }, { revision: 'C', date: '2026-04-01', text: '' }]);
    assert.deepEqual(rows.map((r) => [r.revision, r.date, r.text, r.own]), [['C', '2026-04-01', '', true], ['B', '2026-03-02', 'Ny dörr', false], ['A', '2026-01-10', 'Bygglov', false], ['0', '', '', false]]);
    assert.deepEqual(m.revisionRows(docs, undefined), [], 'no document, no revisions of the model');
    // The title block: the table's first row, with the table or without it.
    const held = [{ id: 1, identification: 'A-1', name: 'Plan', revision: 'A', status: 'FINAL', date: '2026-01-10' }, { id: 2, identification: 'A-1', name: 'Plan 1', revision: 'B', status: 'DRAFT', date: '2026-03-02' }];
    const says = (x) => { const got = m.documentOf(held, docs, x); return got && [got.name, got.revision, got.date, got.status]; };
    assert.deepEqual(says({ document: 'A-1' }), ['Plan 1', 'B', '2026-03-02', 'DRAFT'], 'the model\'s newest');
    assert.deepEqual(says({ document: 'A-1', revisions: { rows: [{ revision: 'C', date: '2026-04-01', text: '' }] } }), ['Plan 1', 'C', '2026-04-01', ''], 'the one written, without a status the model does not have');
    assert.deepEqual(says({ document: 'A-1', revisions: { rows: [{ revision: 'b', date: '2026-03-05', text: '' }] } }), ['Plan 1', 'B', '2026-03-05', 'DRAFT'], 'the model\'s, with the date written for it');
    assert.deepEqual([says({ document: 'X' }), says({})], [null, null]);
    const templates = D.require('data/drawing-templates'); const other = { kind: 'elevation', side: '-y' };
    templates.apply(templates.from(d, ['content']), other); assert.ok(other.legend === true && other.keynotes === 'type' && !other.revisions, 'a template takes the lists, not the revisions');
    return 'ok';
  });

  async function withHouse(name, fn, documents = DOCS) {
    const bare = D.require('tests/fixtures/drawing-house').ifcText({}); const pane = /(#\d+)=IFCWINDOW\(/.exec(bare)[1];
    documents += `\n#99010=IFCWINDOWTYPE('0Wtype0000000000000001',$,'Fast 12x12',$,$,$,$,$,$,.WINDOW.,.SINGLE_PANEL.,$,$);\n#99011=IFCRELDEFINESBYTYPE('0Wtype0000000000000002',$,$,$,(${pane}),#99010);`;
    const text = bare.replace(/ENDSEC;(\s*)END-ISO/, (_m, a) => documents + '\nENDSEC;' + a + 'END-ISO');
    const house = await D.require('io/import').run(new File([text], 'listor.ifc'), { format: 'model' }, null, name);
    try { return await fn(house); } finally { await D.require('data/datasets').remove(house.id).catch(() => {}); }
  }

  test('sheet notes: the sheet has the keynotes, the legend of what is drawn and the revisions, as lists and a table in the PDF, and the marks go into IFC', async (assert) => {
    await withHouse('Listhuset', async (house) => {
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const ds = await D.require('data/datasets').get(house.id);
      const build = D.require('viz/plan-sheet').build; const lists = { keynotes: 'material', legend: true };
      const drawings = [{ ...PLAN, ...lists, document: 'A-1', revisions: { rows: [{ revision: 'C', date: '2026-04-01', text: 'Flyttad vägg' }] } }, { ...A, ...lists }, { kind: 'elevation', side: '-y', ...lists }, { ...PLAN, ...lists, also: [{ ...A, ...lists }] }, PLAN,
        { ...PLAN, keynotes: 'notes', notes: [{ text: 'Ny balk', at: [2, 3], to: [4, 5] }] }];
      const [plan, section, front, both, bare, own] = (await sheets.sheetsOf(ds, { drawings })).sheets;
      assert.ok(plan.facts.keynotes.some((x) => /Tegel/.test(x.text) && /Betong/.test(x.text)) && plan.facts.marks.every((m) => m.element), JSON.stringify(plan.facts.keynotes));
      assert.ok(front.facts.marks.every((m) => m.element), 'the facade\'s marks');
      // P-1146: what is seen beyond the cut has its number too, and the list its line.
      const cross = (await sheets.sheetsOf(ds, { drawings: [{ kind: 'section', id: 'B', axis: 'y', at: 3.1, flip: true, keynotes: 'type' }] })).sheets[0]; const window2 = cross.facts.marks.find((m) => m.text === 'Fast 12x12');
      assert.ok(window2 && cross.facts.keynotes.some((x) => x.text === 'Fast 12x12' && x.n === window2.n), 'the window beyond the section: ' + JSON.stringify(cross.facts.marks));
      const typed = (await sheets.sheetsOf(ds, { drawings: [{ kind: 'elevation', side: '-y', keynotes: 'type' }] })).sheets[0];
      const mark = typed.facts.marks.find((m) => m.text === 'Fast 12x12'); assert.ok(mark && mark.to[0] > 6.5 && mark.to[0] < 8.7 && mark.to[1] > 0.8 && mark.to[1] < 2.2, 'P-1088: the window in the facade has its mark, though its lines are the wall\'s opening\'s: ' + JSON.stringify(typed.facts.marks));
      assert.deepEqual(plan.facts.revisions.map((r) => r.revision), ['C', 'B', 'A', '0'], 'the document\'s, the issue before it and the one written; not the other document\'s');
      assert.equal(plan.facts.revisions[1].text, 'Ny dörr mot norr');
      const titled = (o) => o.site.title.map((x) => x.text).find((x) => x.startsWith(t('drawing.doc.revision', { revision: '\u0000' }).split('\u0000')[0]));
      assert.equal(titled(plan), t('drawing.doc.revision', { revision: 'C', status: '–', date: '2026-04-01' }), 'the title block says the table\'s first row');
      const [unlisted, shared] = (await sheets.sheetsOf(ds, { drawings: [{ ...PLAN, document: 'A-1' }, { ...drawings[0], also: [{ ...A }] }] })).sheets;
      assert.equal(titled(unlisted), t('drawing.doc.revision', { revision: 'B', status: t('drawing.doc.status.final'), date: '2026-03-02' }), 'without the table the model\'s newest');
      assert.equal(titled(shared), titled(plan), 'and with several drawings on the sheet');
      const rows = (await sheets.listOf(ds, { drawings: [drawings[0]] })).rows[0]; assert.deepEqual([rows[7], rows[9]], ['C', '2026-04-01'], 'the sheet list too');
      const sent = (await sheets.ifcStepsOf(ds, { drawings: [drawings[0]] })).steps.find((x) => /_drawing$/.test(x.tool)).args.sheet;
      assert.equal(sent.revision, 'B', 'the drawing goes on the newest sheet of the model, which keeps its own revision');
      // The rooms' colours (P-818) and the drawing's legend, each in its section of the column.
      const [filled, two] = (await sheets.sheetsOf(ds, { drawings: [{ ...PLAN, ...lists, colours: 'name' }, { ...PLAN, ...lists, colours: 'name', also: [{ ...PLAN, ...lists, colours: 'name', cut: 1.2 }] }] })).sheets;
      for (const o of [filled, two]) {
        const heads = o.site.sections.map((s) => s.heading); const swatches = o.site.sections.reduce((n, s) => n + (s.swatches || []).length + (s.items || []).length, 0);
        assert.equal(heads.filter((x) => x === t('drawing.colours.name')).length, 1, 'the rooms\' colours once: ' + heads); assert.equal(heads.filter((x) => x === t('drawing.legend')).length, 1, String(heads));
        assert.equal(build(o).pages.join('').split('data-tag="Lbl"').length - 1, swatches, 'a sign for every line of both');
      }
      const legend = plan.facts.legend.join('|');
      for (const key of ['cut', 'seen', 'door', 'section', 'keynote']) assert.ok(legend.includes(t('drawing.legend.' + key)), key + ' in ' + legend);
      for (const key of ['new', 'demolish', 'above', 'hidden', 'level']) assert.ok(!legend.includes(t('drawing.legend.' + key)), key + ' is not on the plan: ' + legend);
      assert.ok(/Betong/.test(legend) && /Mineralull/.test(legend), 'the hatchings with their materials: ' + legend);
      assert.ok(section.facts.legend.includes(t('drawing.legend.level')) && !section.facts.legend.includes(t('drawing.legend.door')) && !front.facts.legend.includes(t('drawing.legend.cut')), JSON.stringify([section.facts.legend, front.facts.legend]));
      assert.ok(front.facts.marks.length > 0, 'an elevation has its marks');
      const svg = build(plan).pages.join('');
      const doc = new DOMParser().parseFromString(build(plan).pages[0], 'image/svg+xml');
      const tags = (name) => Array.from(new DOMParser().parseFromString(svg.replace(/<\/svg><svg[^>]*>/g, ''), 'image/svg+xml').querySelectorAll(`[data-tag="${name}"]`));
      assert.ok(!doc.querySelector('parsererror') && tags('TH').length === 3 && tags('TD').length === 12, `the table: ${tags('TH').length} and ${tags('TD').length}`);
      assert.equal(tags('Lbl').length, plan.facts.keynotes.length + plan.facts.legend.length, 'a sign for each line of the lists');
      assert.ok(tags('Lbl').every((g) => g.dataset ? g.dataset.alt : g.getAttribute('data-alt')) && tags('LBody').length === tags('Lbl').length, 'with words for who does not see it');
      assert.equal(both.site.sections.filter((s) => s.legend).length, 1, 'one legend for the drawings of a sheet');
      assert.equal(both.site.sections.filter((s) => s.heading.startsWith(t('drawing.keynotes'))).length, 2, 'each drawing its own numbers');
      assert.ok(!bare.facts.keynotes && !bare.facts.legend && !bare.facts.revisions && !bare.site.sections.some((s) => s.items || s.table), 'nothing unasked for');
      assert.ok(!build(own).pages[0].replace(/data-alt="[^"]*"/g, '').split('data-tag="H2"')[0].includes('>Ny balk<') && own.facts.keynotes[0].text === 'Ny balk', 'the text is in the list, its number on the drawing');
      // Into IFC: each mark a label of its element with the words in full; the write tools take them.
      const { steps } = await sheets.ifcStepsOf(ds, { drawings: drawings.slice(0, 3).concat(drawings[5]) }); const made = steps.filter((x) => /_drawing$/.test(x.tool)).map((x) => x.args);
      assert.equal(made[0].labels.filter((l) => /^\d+: /.test(l.text)).length, plan.facts.marks.length);
      assert.deepEqual(made[3].labels.filter((l) => !l.element).map((l) => l.text), ['Ny balk'], 'the drawing\'s own text once');
      const writeTools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const cs = writeTools.create(house.id);
      for (const step of steps) { const out = writeTools.call(cs, step.tool, step.args); assert.ok(out.ok, step.tool + ': ' + JSON.stringify(out)); }
      const dxf = await (await D.ensure(['kontrollera'], () => D.require('viz/model-dxf'))).fromSheets([plan, own], { name: 'x' }); const text = new TextDecoder().decode(dxf.bytes);
      assert.ok(dxf.layers.includes('KEYNOTES') && text.includes('Ny balk'), 'in CAD the numbers on a layer of their own, and the texts');
    });
  }, 240000);

  test('sheet notes: the form chooses the lists, shows the model\'s revisions and adds one', async (assert) => {
    const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } return v; };
    await withHouse('Listformuläret', async (house) => {
      const store = D.require('data/model-drawings'); const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form'));
      await store.write(house.id, { drawings: [{ ...PLAN, document: 'A-1' }] });
      const host = h('div', { style: { position: 'fixed', left: '0', top: '0', width: '600px', maxHeight: '100vh', overflow: 'auto', zIndex: '9999', background: 'var(--dm-surface)' } }); const form = formMod.create(house.id, { index: 0 }, {});
      host.append(form.preview, form.side); document.body.append(host);
      try {
        const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`)); const read = async () => (await store.read(house.id)).drawings[0];
        await waitFor(() => find('keynotes') && /1:\d/.test(find('about').textContent), 'the form');
        host.querySelector('[data-drawing-section="lists"]').open = true;
        const pick = find('keynotes'); pick.value = 'material'; pick.dispatchEvent(new Event('change'));
        for (const name of ['legend', 'revisions']) { const el = find(name); el.checked = true; el.dispatchEvent(new Event('change')); }
        assert.deepEqual(Array.from(find('revisions-model').children).map((x) => x.textContent.slice(0, 14)), ['B · 2026-03-02', 'A · 2026-01-10', '0 · 2025-12-01'], 'the model\'s, the newest first');
        find('revision-add').click();
        assert.equal(find('revision').value, 'C', 'the next letter');
        const text = find('revision-text'); text.value = 'Flyttad vägg'; text.dispatchEvent(new Event('change'));
        const kept = await waitFor(async () => { const d = await read(); return d.revisions && d.revisions.rows[0] && d.revisions.rows[0].text ? d : null; }, 'the lists kept');
        assert.ok(kept.keynotes === 'material' && kept.legend === true && kept.revisions.rows[0].revision === 'C', JSON.stringify(kept));
        await waitFor(() => /1:\d/.test(find('about').textContent), 'the sheet drawn');
        assert.ok(host.querySelector('[data-drawing-section="lists"]').open, 'the section stays open');
        find('revision-remove').click(); await waitFor(async () => (await read()).revisions.rows.length === 0, 'the row removed');
        const off = find('revisions'); off.checked = false; off.dispatchEvent(new Event('change')); await waitFor(async () => !(await read()).revisions, 'the table off');
        const { nextOf } = D.require('ui/viz/drawing-lists'); assert.deepEqual(['', 'A', 'P01', '9', 'Z', 'BA'].map(nextOf), ['A', 'B', 'P02', '10', '', 'BB']);
      } finally { form.dispose(); host.remove(); }
    });
  }, 240000);

  /** One sheet's document as an ordinary model has it, in revision B. */
  const ONE = DOCS.split('\n')[1];
  const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } return v; };

  test('sheet notes P-877: the table as set_revisions, the oldest first, several sheets as the issues of one, and why it cannot be written', (assert) => {
    const m = D.require('data/model-drawings');
    const held = (id, revision, scope, identification = 'A-1') => ({ id, identification, name: 'Plan', scope, revision, status: 'FINAL', date: '' });
    const doc = (id, revision, date, text, earlier = [], identification = 'A-1') => ({ id, identification, revision, date, text, status: 'FINAL', related: earlier, earlier });
    const C = { revision: 'C', date: '2026-04-01', text: 'Flyttad vägg' }; const d = (...rows) => ({ document: 'A-1', revisions: { rows } });
    const one = [[held(1, 'B', 'SHEET')], [doc(1, 'B', '2026-03-02', 'Ny dörr')]];
    const got = m.revisionStep(one[0], one[1], d(C, { revision: 'A', date: '2026-01-10', text: '' }), 'IFC4');
    assert.deepEqual(got.step, { tool: 'set_revisions', args: { document: 'A-1', revisions: [{ revision: 'A', date: '2026-01-10', description: null }, { revision: 'B', date: '2026-03-02', description: 'Ny dörr', status: 'FINAL' }, { revision: 'C', date: '2026-04-01', description: 'Flyttad vägg' }] } });
    // Written: the issue in force on the first document, the earlier ones of the core's own.
    const after = [[held(1, 'C', 'SHEET'), held(8, 'A', ''), held(9, 'B', '')], [doc(1, 'C', '2026-04-01', 'Flyttad vägg', [8, 9]), doc(8, 'A', '2026-01-10', ''), doc(9, 'B', '2026-03-02', 'Ny dörr')]];
    assert.equal(m.revisionStep(after[0], after[1], d(C)).why, 'same');
    assert.deepEqual(m.revisionStep(after[0], after[1], d(C, { revision: 'D', date: '2026-05-01', text: '' })).step.args.revisions.map((r) => r.revision), ['A', 'B', 'C', 'D'], 'all of them, since the list replaces what was written');
    assert.deepEqual(m.revisionStep(one[0], one[1], d({ ...C, status: 'DRAFT' })).step.args.revisions.map((r) => r.status), ['FINAL', 'DRAFT'], 'each its own status');
    // Another program's documents: a sheet for each issue, or an earlier issue that is a document of another identification.
    const two = [[held(1, 'A', 'SHEET'), held(2, 'B', 'SHEET')], [doc(1, 'A', '2026-01-10', ''), doc(2, 'B', '2026-03-02', '')]];
    const both = m.revisionStep(two[0], two[1], d(C)); assert.deepEqual([both.step.args.adopt, both.step.args.revisions.map((r) => r.revision)], [true, ['A', 'B', 'C']]);
    assert.ok(m.revisionStep(two[0], two[1], { document: 'A-1' }).step, 'without a new issue too: the drawing goes to the newest');
    assert.deepEqual(m.inForce(two[0], two[1], 'A-1').map((x) => x.id), [2, 1]);
    assert.equal(m.revisionStep([held(1, 'B', 'SHEET'), held(2, 'B', 'SHEET')], one[1], d(C)).why, 'twice');
    const turned = m.revisionStep([held(1, 'B', 'SHEET'), held(2, 'A', '', 'A-1-0')], [doc(1, 'B', '2026-03-02', '', []), { ...doc(2, 'A', '2026-01-10', '', [], 'A-1-0'), related: [1] }].map((x, i) => (i ? x : { ...x, related: [2] })), d(C));
    assert.deepEqual([turned.step.args.revisions.map((r) => r.revision), turned.left], [['B', 'C'], ['A']]);
    const why = (documents, x, schema) => m.revisionStep(documents, one[1], x, schema).why;
    assert.deepEqual([why(one[0], d(C), 'IFC2X3'), why([held(1, 'B', '')], d(C)), why(one[0], d({ revision: '', date: '', text: 'x' })), why(one[0], { revisions: { rows: [C] } }), why(one[0], d({ ...C, text: 'x'.repeat(201) }))], ['schema', 'unwritten', 'unmarked', 'nodoc', 'long']);
  });

  test('sheet notes P-877: the form hands the table to the model\'s change set, and says why it cannot', async (assert) => {
    for (const [documents, whole] of /** @type {any[]} */ ([[ONE, true], [DOCS, true], [ONE.replace("'SHEET'", '$'), false]])) {
      await withHouse('Revideringshuset', async (house) => {
        const store = D.require('data/model-drawings'); const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form'));
        await store.write(house.id, { drawings: [{ ...PLAN, document: 'A-1', revisions: { rows: [{ revision: 'C', date: '2026-04-01', text: 'Flyttad vägg' }] } }] });
        const asked = /** @type {any[]} */ ([]); const ctx = { store: { set: (x) => asked.push(x), get: () => ({}) }, shell: { activate: (x) => asked.push(x) } };
        const host = h('div', { style: { position: 'fixed', left: '0', top: '0', width: '600px', maxHeight: '100vh', overflow: 'auto', zIndex: '9999', background: 'var(--dm-surface)' } }); const form = formMod.create(house.id, { index: 0 }, { ctx });
        host.append(form.preview, form.side); document.body.append(host);
        try {
          const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`));
          await waitFor(() => find('revisions-write') && /1:\d/.test(find('about').textContent), 'the form');
          host.querySelector('[data-drawing-section="lists"]').open = true;
          const button = find('revisions-write');
          if (!whole) {
            assert.ok(button.disabled && find('revisions-why').dataset.drawingRevisionsWhy === 'unwritten', 'the document is on no sheet yet');
            return;
          }
          assert.ok(!button.disabled, 'it can be written'); assert.equal((find('revisions-why') || { dataset: {} }).dataset.drawingRevisionsWhy, documents === DOCS ? 'left' : undefined);
          const status = find('revision-status'); status.value = 'DRAFT'; status.dispatchEvent(new Event('change'));
          button.click(); await waitFor(() => asked.length === 2, 'the step handed over');
          assert.deepEqual([asked[0].openModelAi.mode, asked[0].openModelAi.steps.map((s) => s.tool), asked[1]], ['change', ['set_revisions'], 'rita']);
          const writeTools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const cs = writeTools.create(house.id); const step = asked[0].openModelAi.steps[0];
          const out = writeTools.call(cs, step.tool, step.args); assert.ok(out.ok, JSON.stringify(out));
          assert.deepEqual([step.args.adopt, step.args.revisions.map((r) => [r.revision, r.status])], documents === DOCS ? [true, [['A', 'REVISION'], ['B', 'FINAL'], ['C', 'DRAFT']]] : [undefined, [['B', 'FINAL'], ['C', 'DRAFT']]]);
        } finally { form.dispose(); host.remove(); }
      }, documents);
    }
  }, 240000);

  test('sheet notes P-877 with Python: the drawing and its table written, the newest issue on the drawing\'s sheet and the earlier ones documents of their own', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    let second = null;
    try {
      await withHouse('Revideringar Python', async (house) => {
        const m = D.require('data/model-drawings'); const datasets = D.require('data/datasets'); const { bridge } = D.require('data/python-bridge');
        const writeTools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
        const d = { ...PLAN, document: 'A-1', revisions: { rows: [{ revision: 'A', date: '2026-01-10', text: 'Bygglov' }, { revision: 'C', date: '2026-04-01', text: 'Flyttad vägg' }] } };
        const ds = await datasets.get(house.id); const drawn = (await sheets.ifcStepsOf(ds, { drawings: [d] })).steps.filter((s) => s.tool === 'create_drawing');
        const table = m.revisionStep(await m.documentsOf(house.id), await m.revisionsOf(house.id), d, ds.model.schema); assert.ok(table.step, table.why);
        await bridge.start(); await waitFor(() => bridge.state !== 'busy', 'Python free');
        const cs = writeTools.create(house.id);
        for (const step of drawn.concat([table.step])) { const out = writeTools.call(cs, step.tool, step.args); assert.ok(out.ok, step.tool + ': ' + JSON.stringify(out)); }
        const preview = await D.require('data/ifc-ops').previewChangeset(house.id, writeTools.toWheel(cs), { changesetId: cs.id });
        assert.equal(preview.report.errors, 0, JSON.stringify(preview.report.findings));
        second = await D.require('io/import').run(new File([preview.bytes], 'reviderad.ifc'), { format: 'model' }, null, 'Reviderad');
        const documents = await m.documentsOf(second.id); const docs = await m.revisionsOf(second.id);
        assert.deepEqual(m.revisionRows(docs, 'A-1').map((r) => [r.revision, r.date, r.text]), [['C', '2026-04-01', 'Flyttad vägg'], ['B', '2026-03-02', 'Ny dörr mot norr'], ['A', '2026-01-10', 'Bygglov']]);
        const sheet = documents.filter((x) => x.identification === 'A-1' && x.scope === 'SHEET'); assert.deepEqual(sheet.map((x) => [x.id, x.revision]), [[99002, 'C']], 'the same document, now in revision C');
        const text = new TextDecoder().decode(preview.bytes); const drawing = documents.find((x) => x.scope === 'DRAWING');
        assert.ok(drawing && new RegExp(`=IFCDOCUMENTINFORMATIONRELATIONSHIP\\([^;]*#99002,\\(#${drawing.id}\\),'Includes'\\)`).test(text), 'the drawing on the newest issue: ' + (text.match(/=IFCDOCUMENTINFORMATIONRELATIONSHIP[^;]*/g) || []).join(' '));
        assert.equal(m.documentOf(documents, docs, { document: 'A-1' }).revision, 'C', 'the title block without the app\'s own rows');
        assert.equal(m.revisionStep(documents, docs, d).why, 'same', 'nothing more to write');
      }, ONE);
    } finally { if (second) await D.require('data/datasets').remove(second.id).catch(() => {}); }
    return 'ok';
  }, 900000);

  test('sheet notes P-882 with Python: several sheets of one identification become the revisions of one, each with all it said, and the drawing goes on the newest', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    let second = null;
    try {
      await withHouse('Flera blad Python', async (house) => {
        const m = D.require('data/model-drawings'); const datasets = D.require('data/datasets'); const { bridge } = D.require('data/python-bridge');
        const writeTools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
        const d = { ...PLAN, document: 'A-1', revisions: { rows: [{ revision: 'C', date: '2026-04-01', text: 'Flyttad vägg', status: 'DRAFT' }] } }; const ds = await datasets.get(house.id);
        const drawn = (await sheets.ifcStepsOf(ds, { drawings: [d] })).steps.filter((s) => s.tool === 'create_drawing');
        const table = m.revisionStep(await m.documentsOf(house.id), await m.revisionsOf(house.id), d, ds.model.schema); assert.ok(table.step && table.step.args.adopt, table.why);
        await bridge.start(); await waitFor(() => bridge.state !== 'busy', 'Python free');
        const cs = writeTools.create(house.id);
        for (const step of drawn.concat([table.step])) { const out = writeTools.call(cs, step.tool, step.args); assert.ok(out.ok, step.tool + ': ' + JSON.stringify(out)); }
        const preview = await D.require('data/ifc-ops').previewChangeset(house.id, writeTools.toWheel(cs), { changesetId: cs.id });
        assert.equal(preview.report.errors, 0, JSON.stringify(preview.report.findings));
        second = await D.require('io/import').run(new File([preview.bytes], 'ett-blad.ifc'), { format: 'model' }, null, 'Ett blad');
        const documents = await m.documentsOf(second.id); const docs = await m.revisionsOf(second.id);
        assert.deepEqual(m.revisionRows(docs, 'A-1').map((r) => [r.revision, r.date, r.text, r.status]), [['C', '2026-04-01', 'Flyttad vägg', 'DRAFT'], ['B', '2026-03-02', 'Ny dörr mot norr', 'FINAL'], ['A', '2026-01-10', 'Bygglov', 'REVISION'], ['0', '2025-12-01', 'Förhandskopia', 'DRAFT']]);
        assert.deepEqual(documents.filter((x) => x.scope === 'SHEET' && x.identification === 'A-1').map((x) => [x.id, x.revision]), [[99002, 'C']], 'one sheet, the newest');
        const text = new TextDecoder().decode(preview.bytes); const drawing = documents.find((x) => x.scope === 'DRAWING');
        assert.ok(new RegExp(`=IFCDOCUMENTINFORMATIONRELATIONSHIP\\([^;]*#99002,\\(#${drawing.id}\\),'Includes'\\)`).test(text) && /'Replacement'\)/.test(text), (text.match(/=IFCDOCUMENTINFORMATIONRELATIONSHIP[^;]*/g) || []).join(' '));
        const why = m.revisionStep(documents, docs, d); assert.equal(why.why, 'same', JSON.stringify(why));
      });
    } finally { if (second) await D.require('data/datasets').remove(second.id).catch(() => {}); }
    return 'ok';
  }, 900000);
})();
