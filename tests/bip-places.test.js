// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The property set BIP worked out from IFC's own places (data/bip-places, P-1623), in IFC4 and IFC 4.3: the copy that has it and the model that does not, a set
 * the file has already, its facts moved to the places and undone, the export that tells what is missing, and the copy after the review before sharing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { start, waitFor } = D.require('tests/person');
  const SCHEMAS = ['IFC4', 'IFC4X3_ADD2']; const CLASSES = ['IFCDUCTSEGMENT', 'IFCFAN', 'IFCWALL'];
  const made = [];
  const clean = async () => { for (const id of made.splice(0)) await D.require('data/datasets').remove(id).catch(() => {}); };
  const parts = () => D.ensure(['kontrollera', 'issues', 'import'], () => D.require('data/bip-places'));
  const load = async (text, name) => { const ds = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds; };
  const text = (bytes) => new TextDecoder().decode(bytes); const bytesOf = (s) => new TextEncoder().encode(s); const label = (v) => `IFCLABEL('${v}')`;

  /** Two ducts of a type, a fan of another and a wall of none, in no system. @param {string} schema @param {(m: any, x: any) => void} [more] */
  function house(schema, more) {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'don.ifc' }); const list = (ids) => ids.map((i) => '#' + i).join(',');
    const el = (cls, name, tag, tail = ',$') => m.add(`${cls}('${m.G()}',$,'${name}',$,$,#${m.place()},#${m.box()},${tag}${tail})`);
    const x = { ducts: [el('IFCDUCTSEGMENT', 'Kanal 1', "'K-1'"), el('IFCDUCTSEGMENT', 'Kanal 2', '$')], fan: el('IFCFAN', 'Fl\\X\\E4kt', "'1234567'"), wall: el('IFCWALL', 'V\\X\\E4gg', '$'), type: 0, fanType: 0, list };
    m.contain(m.storeys[0], [...x.ducts, x.fan, x.wall]);
    x.type = m.add(`IFCDUCTSEGMENTTYPE('${m.G()}',$,'Rund kanal',$,$,$,$,$,$,.RIGIDSEGMENT.)`); x.fanType = m.add(`IFCFANTYPE('${m.G()}',$,'FF1',$,$,$,$,$,$,.NOTDEFINED.)`);
    m.add(`IFCRELDEFINESBYTYPE('${m.G()}',$,$,$,(${list(x.ducts)}),#${x.type})`); m.add(`IFCRELDEFINESBYTYPE('${m.G()}',$,$,$,(#${x.fan}),#${x.fanType})`);
    if (more) more(m, x); return { m, x, text: m.text().replace("'IFC4'", `'${schema}'`) };
  }
  /** The places filled: two systems, one within the other's parts, classes on the element, the type and the system, a declaration and an assessment. */
  function filled(m, x) {
    const system = (name, ids) => { const s = m.add(`IFCDISTRIBUTIONSYSTEM('${m.G()}',$,'${name}',$,$,$,.VENTILATION.)`); m.add(`IFCRELASSIGNSTOGROUP('${m.G()}',$,$,$,(${x.list(ids)}),$,#${s})`); return s; };
    const air = system('LB01', [...x.ducts, x.fan]); system('LB01-T', x.ducts);
    const root = (name) => m.add(`IFCCLASSIFICATION('K\\X\\E4lla',$,$,'${name}',$,$,$)`); const bsab = root('BSAB 96'); const cls = (ids, code, name, on) => m.add(`IFCRELASSOCIATESCLASSIFICATION('${m.G()}',$,$,$,(${x.list(ids)}),#${m.add(`IFCCLASSIFICATIONREFERENCE($,${code},${name},#${on},$,$)`)})`);
    cls([x.type], "'QLB.1'", "'P\\X\\E5hittad'", bsab); cls([x.wall], "'99.X'", '$', bsab); cls([air], "'SC.9'", '$', root('Aff')); cls([x.type], '$', "'Accepteras'", root('SundaHus')); cls([x.fan], "'A'", '$', root('Egen lista'));
    m.add(`IFCRELASSOCIATESDOCUMENT('${m.G()}',$,$,$,(#${x.type}),#${m.add("IFCDOCUMENTREFERENCE($,'BVD ID 1','Byggvarudeklaration',$,$)")})`);
    m.add(`IFCRELASSOCIATESLIBRARY('${m.G()}',$,$,$,(#${x.fanType}),#${m.add(`IFCLIBRARYREFERENCE($,'SH-2',$,$,$,#${m.add("IFCLIBRARYINFORMATION('SundaHus Milj\\X\\F6data',$,$,$,$,$)")})`)})`);
  }
  /** Every set BIP of a file by the objects' ids, read as another program would: name, type and value. */
  function sets(file) {
    const at = new Map(Array.from(file.matchAll(/^#(\d+)=(\w+)\((.*)\);$/gm), (x) => [x[1], x])); const out = {}; const refs = (s) => Array.from(s.matchAll(/#(\d+)/g), (x) => x[1]);
    for (const r of at.values()) if (r[2] === 'IFCRELDEFINESBYPROPERTIES') { const s = at.get((/#(\d+)$/.exec(r[3]) || [])[1]); if (!s || !s[3].includes("'BIP'")) continue; const said = refs((/\(([^()]*)\)$/.exec(s[3]) || [])[1]).map((id) => (/^'([^']*)',\$,(.*),\$$/.exec(at.get(id)[3]) || []).slice(1)); for (const id of refs((/\(([^()]*)\)/.exec(r[3]) || [])[1])) out[id] = (out[id] || []).concat([Object.fromEntries(said)]); }
    return out;
  }

  test('bip: the set is worked out from names, tags, systems, classes and references, as labels in a copy only (P-1623)', async (assert) => {
    const bip = await parts();
    for (const schema of SCHEMAS) {
      const { text: file, x } = house(schema, filled); const got = await bip.copy(bytesOf(file), { classes: CLASSES }); const said = sets(text(got.bytes)); const L = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, label(v)]));
      const type = { BSABwr: 'QLB.1', AFF: 'SC.9', BPD: 'BVD ID 1', BPDStatus: 'Accepteras' };
      assert.deepEqual(said[x.ducts[0]], [L({ TypeID: 'Rund kanal', SystemID: 'LB01-T', BSABwr: type.BSABwr, ObjectID: 'K-1', BPD: type.BPD, BPDStatus: type.BPDStatus })], schema + ': the system with the fewest parts, and its classes');
      assert.deepEqual(said[x.fan], [L({ TypeID: 'FF1', SystemID: 'LB01', ObjectID: '1234567', AFF: 'SC.9', BPD: 'SH-2' })], 'the system\'s class, and never a list of another name'); assert.deepEqual(said[x.wall], [L({ BSABe: '99.X' })]);
      assert.deepEqual([got.objects, got.all, got.lacks], [4, 4, { TypeID: 1, SystemID: 1, BSABe: 3, BSABwr: 2, ObjectID: 2, AFF: 3, BPD: 1, BPDStatus: 2 }]);
      const look = await bip.read(bytesOf(file), CLASSES); assert.deepEqual([look.all, look.flows, look.loose, look.grouped, look.numeric, look.lacks], [4, 3, 0, 0, 1, got.lacks], 'told before it is made');
      const answered = sets(text((await bip.copy(bytesOf(file), { classes: CLASSES, bpd: 'answer' })).bytes)); assert.deepEqual([x.ducts[0], x.wall].map((id) => answered[id][0].BPD), [label('J'), label('O')]);
      assert.equal(sets(text((await bip.copy(bytesOf(file), { classes: CLASSES, bpd: 'answer', none: 'N' })).bytes))[x.wall][0].BPD, label('N'), 'no only when chosen');
      const lines = new Set(text(got.bytes).split('\n')); assert.ok(file.split('\n').every((l) => lines.has(l)), 'all that was there stands');
      const again = await bip.copy(got.bytes, { classes: CLASSES }); assert.deepEqual(sets(text(again.bytes)), said, 'one set, however often'); assert.equal(text(again.bytes).split("'BIP'").length, text(got.bytes).split("'BIP'").length);
    }
    return 'ok';
  }, 60000);

  test('bip: a set in the file is read, its facts are moved to the places where they have one, and come back in the copy (P-1623)', async (assert) => {
    const bip = await parts(); const all = { TypeID: 'K1', SystemID: 'LB02', BSABe: '57.X', BSABwr: 'QLB.1', AFF: 'T9.1', BPD: 'BVD ID 7', BPDStatus: 'Byggvarubed\\X\\F6mningen A' }; const labels = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, label(v)]));
    for (const schema of SCHEMAS) {
      const { text: file, x } = house(schema, (m, y) => { m.properties(y.ducts, 'BIP', labels(Object.assign({}, all, { Isolering: 'x' }))); m.properties([y.fan], 'BIP', labels({ SystemID: 'LB02', ObjectID: 'F-1', BPD: 'J' })); m.properties([y.wall], 'BIP', labels({ TypeID: 'YV1', SystemID: 'V', BPD: '42' })); });
      const look = await bip.read(bytesOf(file), CLASSES); assert.deepEqual([look.grouped, look.differ, look.lacks.BSABe], [4, 3, 2]);
      const first = sets(text((await bip.copy(bytesOf(file), { classes: CLASSES })).bytes)); assert.equal(first[x.ducts[0]].length, 1); assert.deepEqual([first[x.ducts[0]][0].TypeID, first[x.ducts[0]][0].Isolering, first[x.ducts[0]][0].AFF], [label('Rund kanal'), label('x'), label('T9.1')], 'the places stand, and the rest goes along');
      assert.equal(sets(text((await bip.copy(bytesOf(file), { classes: CLASSES, keep: true })).bytes))[x.ducts[0]][0].TypeID, label('K1'), 'unless the file\'s set is chosen');
      const got = await bip.move(bytesOf(file)); const after = text(got.bytes); assert.deepEqual(got.left.map((l) => `${l.name} ${l.why} ${l.n}`).sort(), ['BPD answer 1', 'BPD which 1', 'ObjectID tag 1', 'SystemID nosystem 1', 'TypeID notype 1']);
      const places = await bip.read(got.bytes, CLASSES); const facts = (id) => places.kinds[places.of[id]]; const { BPDStatus, ...plain } = all; const sorted = (o) => Object.entries(o).sort(); assert.deepEqual(sorted(facts(x.ducts[1])), sorted(Object.assign(plain, { BPDStatus: 'Byggvarubedömningen A' })), schema); assert.equal(facts(x.fan).SystemID, 'LB02');
      assert.ok(new RegExp(`IFCDUCTSEGMENTTYPE\\('[^']*',\\$,'K1','Rund kanal'`).test(after), 'the type\'s old name is its description'); assert.equal((after.match(/IFCDISTRIBUTIONSYSTEM\(/g) || []).length, 1, 'one system for all'); assert.ok(new RegExp(`IFCRELASSOCIATESDOCUMENT\\([^;]*\\(#${x.type}\\)`).test(after), 'once, on the type');
      assert.deepEqual(sets(after)[x.ducts[0]], [{ Isolering: label('x') }], 'only what is not of the list is left'); assert.equal((await bip.move(got.bytes)).changed, false, 'the same again changes nothing');
      const back = sets(text((await bip.copy(got.bytes, { classes: CLASSES })).bytes)); const { BPDStatus: _s, ...want } = labels(Object.assign({}, all, { Isolering: 'x', ObjectID: 'K-1' })); const { BPDStatus: given, ...rest } = back[x.ducts[0]][0]; assert.deepEqual(Object.entries(rest).sort(), Object.entries(want).sort(), 'and the copy says what the set did'); assert.ok(/^IFCLABEL\('Byggvarubed/.test(given));
    }
    assert.ok(/IFC2X3/.test(await bip.move(bytesOf(house('IFC2X3').text)).then(() => '', (err) => err.message)));
    return 'ok';
  }, 60000);

  test('bip: a name that several share is moved only when they agree, and nothing in a place is written over (P-1623)', async (assert) => {
    const bip = await parts(); const L = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, label(v)]));
    const { text: file } = house('IFC4', (m, x) => { filled(m, x); m.properties([x.ducts[0]], 'BIP', L({ TypeID: 'K1', BSABwr: 'QLB.2', SystemID: 'LB03' })); m.properties([x.ducts[1]], 'BIP', L({ TypeID: 'K2', BSABwr: 'QLB.1', SystemID: 'LB03' })); });
    const got = await bip.move(bytesOf(file)); const after = text(got.bytes); assert.deepEqual(got.left.map((l) => `${l.name} ${l.value} ${l.why}`).sort(), ['BSABwr QLB.2 other', 'TypeID K1 one', 'TypeID K2 one']);
    assert.ok(/IFCDISTRIBUTIONSYSTEM\('[^']*',\$,'LB03',\$,\$,'LB01-T'/.test(after) && after.includes("'Rund kanal'"), 'the system is renamed and keeps its name in LongName'); assert.ok(!after.includes("'QLB.2'),") || after.includes("IFCLABEL('QLB.2')"));
    return 'ok';
  }, 60000);

  test('bip: the export leaves the model as it is, passes the review before sharing, and the moving can be undone (P-1623)', async (assert) => {
    const bip = await parts(); const datasets = D.require('data/datasets'); const exporter = D.require('io/export');
    try {
      const { text: file } = house('IFC4', (m, x) => { filled(m, x); m.properties([x.wall], 'BIP', { AFF: label('T9.1') }); m.add(`IFCACTOR('${m.G()}',$,$,$,$,#${m.add("IFCPERSON($,'Exempelsson','Anna',$,$,$,$,$)")})`); });
      const ds = await load(file, 'Huset'); const own = async () => text((await D.require('data/model').original(ds.id)).bytes); const before = await own(); const entries = (await datasets.log(ds.id)).length;
      assert.ok(exporter.formatsFor(ds).some((f) => f.id === 'model-bip')); const out = await exporter.exportDataset(ds.id, 'model-bip'); const said = await out.blob.text();
      assert.ok(/BIP\.ifc$/.test(out.filename) && /TypeID 1/.test(out.note), out.note); assert.ok(said.includes("IFCPROPERTYSINGLEVALUE('SystemID',$,IFCLABEL('LB01-T')")); assert.equal(await own(), before, 'the model has not changed'); assert.equal((await datasets.log(ds.id)).length, entries, 'nor its history');
      const scan = await D.ensure(['share'], () => D.require('data/share-scan')); const found = await scan.inspect(ds.id); assert.ok(JSON.stringify(found).includes('Exempelsson'), 'the review finds the person');
      const reviewed = await scan.exportCopy(ds, 'model-bip', { ifc: { persons: 'remove' } }).then((r) => r.blob.text()); assert.ok(reviewed.includes("IFCLABEL('LB01-T')"), 'the reviewed copy has the set'); assert.ok(!reviewed.includes('Exempelsson'), 'and not the person'); assert.equal(await own(), before);
      const got = await bip.apply(ds.id); assert.deepEqual([got.written, got.left.length], [1, 0]); assert.ok(!(await own()).includes("'BIP'"), 'no set in the model');
      const entry = (await datasets.log(ds.id)).find((e) => e.details && e.details.op === 'ifc_facts'); assert.equal(D.require('data/changelog').describe(entry), D.t('bip.step', { n: 1 })); await D.require('data/recipes').undo(ds.id); assert.equal(await own(), before, 'undone');
    } finally { await clean(); }
    return 'ok';
  }, 90000);

  test('bip: Exportera tells what is missing, takes the form of BPD and moves a set the file has (P-1623)', async (assert) => {
    const bip = await parts(); const idb = D.require('platform/storage/idb'); const p = await start(); const { shell } = p;
    try {
      await idb.deleteSetting(bip.SETTING); const { text: file } = house('IFC4X3_ADD2', (m, x) => { filled(m, x); m.properties([x.wall], 'BIP', { AFF: label('T9.1'), TypeID: label('YV1') }); }); const ds = await load(file, 'Huset');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the model'); shell.store.set({ selectedId: ds.id }); await shell.activate('exportera');
      const sel = await waitFor(() => p.all('.dm-center dm-select').find((x) => (x.options || []).some((o) => o.value === 'model-bip')), 20000, 'the formats'); sel.value = 'model-bip'; sel.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => p.see('[data-bip-all="4"]'), 30000, 'the objects read'); const lacks = (n) => { const x = p.see(`[data-bip-lacks="${n}"]`); return x ? Number(x.getAttribute('data-n')) : 0; }; assert.deepEqual(['TypeID', 'SystemID', 'AFF', 'BPD'].map(lacks), [0, 1, 2, 1]);
      await p.choose('[data-bip-bpd]', 'answer.N'); await waitFor(async () => (await idb.getSetting(bip.SETTING, null)) === 'answer', 5000, 'the form kept');
      const note = D.require('ui/share/bip-note'); assert.deepEqual(note.options(ds), { none: 'N', keep: false, bpd: 'answer' });
      await p.press('[data-course="export"]'); const saved = await waitFor(() => p.saved.find((x) => /BIP\.ifc$/.test(x.name)), 30000, 'the file'); const said = await saved.blob.text(); assert.ok(said.includes("IFCPROPERTYSINGLEVALUE('BPD',$,IFCLABEL('N')") && said.includes("IFCPROPERTYSINGLEVALUE('BPD',$,IFCLABEL('J')"));
      await p.press('[data-bip-move]'); await waitFor(() => p.see('[data-bip-left="1"]'), 30000, 'the type without a place told'); assert.equal(p.see('[data-bip-why]').getAttribute('data-bip-why'), 'notype')
      const options = note.options(ds); assert.equal(options.none, 'N', 'the choice stands');
    } finally { await idb.deleteSetting(bip.SETTING); await p.leave(); await clean(); }
    return 'ok';
  }, 120000);

  /** A type of the house as a row of Struktur. */
  const typeRow = (file, id) => ({ id, c: 'IfcDuctSegmentType', n: 'Rund kanal', g: new RegExp(`^#${id}=IFCDUCTSEGMENTTYPE\\('([^']+)'`, 'm').exec(file)[1] });

  test('bip: a type\'s building product declaration is given in Struktur, as a reference to a document (P-1638)', async (assert) => {
    await D.ensure(['ai']); const change = D.require('ui/bearbeta/structure-change'); const writeTools = D.require('ai/write-tools'); const { x, text: file } = house('IFC4'); const row = typeRow(file, x.type); const added = [];
    assert.ok(change.choicesFor(row, { schema: 'IFC4' }).some((c) => c.id === 'change-declare')); assert.ok(!change.choicesFor({ id: 1, c: 'IfcDistributionSystem', n: 'LB01', g: row.g }, { schema: 'IFC4' }).some((c) => c.id === 'change-declare'), 'on types only');
    const cs = writeTools.create('bvd'); const form = change.create({ choice: 'change-declare', row, add: (name, args) => { const out = writeTools.call(cs, name, args); if (out.ok) added.push(args); return out; } }); document.body.appendChild(form.el);
    const put = (k, v) => { const f = form.el.querySelector(`[data-structure-change-field="${k}"]`); f.value = v; f.dispatchEvent(new Event('input')); }; const error = () => (form.el.querySelector('[data-structure-change-error]') || {}).textContent;
    try {
      assert.equal(await form.make(), false); assert.equal(error(), D.t('model.structure.change.declare.needs'));
      put('declare_id', ' BVD ID 1 '); put('declare_link', 'exempel.se/bvd'); assert.equal(await form.make(), false); assert.equal(error(), D.t('model.structure.change.declare.link')); put('declare_link', 'https://example.org/bvd/1'); assert.equal(error(), undefined, 'the refusal goes when the field is changed');
      assert.equal(await form.make(), true, error());
      assert.deepEqual(added, [{ ids: [row.g], name: 'Byggvarudeklaration', identification: 'BVD ID 1', location: 'https://example.org/bvd/1', description: null, remove: null }]); assert.ok(writeTools.describe(cs.ops[0]).includes('BVD ID 1'));
      const off = form.el.querySelector('[data-structure-change-field="out"]'); off.checked = true; off.dispatchEvent(new Event('change')); assert.ok(!form.el.querySelector('[data-structure-change-field="declare_link"]')); assert.equal(await form.make(), true, error()); assert.deepEqual([added[1].remove, added[1].location], [true, null]);
    } finally { form.destroy(); }
    return 'ok';
  }, 60000);

  test('bip: two types with the same declaration keep its link, from the model and from a step not approved yet (P-1638)', async (assert) => {
    await parts(); await D.ensure(['ai']); const change = D.require('ui/bearbeta/structure-change'); const writeTools = D.require('ai/write-tools');
    try {
      const { x, text: file } = house('IFC4', (m, y) => {
        const refer = (type, doc) => m.add(`IFCRELASSOCIATESDOCUMENT('${m.G()}',$,$,$,(#${type}),#${m.add(doc)})`); refer(y.type, "IFCDOCUMENTREFERENCE('https://example.org/bvd/7','BVD ID 7','Byggvarudeklaration','Utg\\X\\E5va 2',$)"); refer(y.type, "IFCDOCUMENTREFERENCE($,'D-1','Drift',$,$)");
        refer(y.type, `IFCDOCUMENTREFERENCE('https://example.org/bvd/8','BVD ID 8',$,$,#${m.add("IFCDOCUMENTINFORMATION('BVD ID 8','Byggvarudeklaration',$,$,$,$,$,$,$,$,$,$,$,$,$,$,$)")})`);
      });
      const ds = await load(file, 'Huset'); const cs = writeTools.create(ds.id); const documents = async () => change.documentsIn(await change.documentRows(ds.id), cs.ops); const fan = { id: x.fanType, c: 'IfcFanType', n: 'FF1', g: '' }; const duct = typeRow(file, x.type);
      const open = (row) => change.create({ choice: 'change-declare', row, documents, add: (name, args) => writeTools.call(cs, name, args) }); const q = (f, k) => f.el.querySelector(`[data-structure-change-field="${k}"]`); const put = (f, k, v) => { q(f, k).value = v; q(f, k).dispatchEvent(new Event('input')); };
      const last = () => cs.ops[cs.ops.length - 1]; const said = (f) => (f.el.querySelector('[data-structure-change-error]') || {}).textContent;
      let form = open(fan); put(form, 'declare_id', 'BVD ID 7'); await waitFor(() => q(form, 'declare_link').value === 'https://example.org/bvd/7', 5000, 'the link there is');
      put(form, 'declare_link', ''); assert.equal(await form.make(), true, said(form)); assert.deepEqual([last().location, last().name, last().description], ['https://example.org/bvd/7', 'Byggvarudeklaration', 'Utg\u00e5va 2'], 'an empty field takes nothing away');
      form = open(fan); put(form, 'declare_id', 'BVD ID 8'); assert.equal(await form.make(), true, said(form)); assert.deepEqual([last().location, last().name], ['https://example.org/bvd/8', null], 'a reference to a document has no name of its own');
      form = open(fan); put(form, 'declare_id', 'D-1'); assert.equal(await form.make(), false); assert.equal(said(form), D.t('model.structure.change.declare.other', { name: 'Drift' }));
      form = open(duct); put(form, 'declare_id', 'BVD ID 9'); put(form, 'declare_link', 'https://example.org/bvd/9'); assert.equal(await form.make(), true, said(form));
      form = open(fan); put(form, 'declare_id', 'BVD ID 9'); assert.equal(await form.make(), true, said(form)); assert.deepEqual([last().ids, last().location], [[x.fanType], 'https://example.org/bvd/9'], 'the link of the step before');
      form = change.create({ choice: 'change-declare', row: fan, documents: () => Promise.reject(new Error('x')), add: () => ({}) }); put(form, 'declare_id', 'A'); assert.equal(await form.make(), false); assert.equal(said(form), D.t('model.structure.change.declare.unread'));
    } finally { await clean(); }
    return 'ok';
  }, 60000);

  test('bip with Python: the declaration the core writes on a type is read as BPD, and goes when it is taken off (P-1638)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const bip = await parts(); await D.ensure(['engines', 'ai']); await D.require('data/python-bridge').bridge.start(); const change = D.require('ui/bearbeta/structure-change'); const writeTools = D.require('ai/write-tools');
    try {
      for (const schema of SCHEMAS) {
        const { x, text: file } = house(schema); const row = typeRow(file, x.type); let ds = await load(file, 'Huset');
        const write = async (v, on = row, docs = undefined) => { const cs = writeTools.create('bvd'); const step = change.stepFor('declare', on, v, [], docs); const out = writeTools.call(cs, step.tool, step.args); assert.ok(out.ok, JSON.stringify(out)); const got = await D.require('data/ifc-ops').previewChangeset(ds.id, writeTools.toWheel(cs)); assert.equal(got.report.errors, 0, JSON.stringify(got.report.findings)); return typeof got.bytes === 'string' ? got.bytes : text(got.bytes); };
        const facts = async (s, id) => { const look = await bip.read(bytesOf(s), CLASSES); return look.kinds[look.of[id]].BPD; };
        const now = await write({ declare_id: 'BVD ID 1', declare_link: 'https://example.org/bvd/1' }); assert.deepEqual([await facts(now, x.ducts[0]), await facts(now, x.ducts[1]), await facts(now, x.fan)], ['BVD ID 1', 'BVD ID 1', undefined], schema); assert.equal((now.match(/=IFCPROPERTYSET\(/g) || []).length, (file.match(/=IFCPROPERTYSET\(/g) || []).length, 'no property set');
        // Another type with the same id and an empty link: one reference, whose link stands.
        ds = await load(now, 'Huset'); const documents = change.documentsIn(await change.documentRows(ds.id)); const both = await write({ declare_id: 'BVD ID 1' }, { ...row, id: x.fanType, c: 'IfcFanType', n: 'FF1', g: new RegExp(`^#${x.fanType}=IFCFANTYPE\\('([^']+)'`, 'm').exec(now)[1] }, documents);
        assert.deepEqual([await facts(both, x.ducts[0]), await facts(both, x.fan)], ['BVD ID 1', 'BVD ID 1']); assert.equal((both.match(/=IFCDOCUMENTREFERENCE\(/g) || []).length, 1); assert.ok(/=IFCDOCUMENTREFERENCE\('https:\/\/example\.org\/bvd\/1','BVD ID 1','Byggvarudeklaration'/.test(both), 'the link stands');
        const gone = await write({ declare_id: 'BVD ID 1', out: true }); assert.equal(await facts(gone, x.ducts[0]), undefined); assert.ok(!gone.includes('IFCDOCUMENTREFERENCE('));
      }
    } finally { await clean(); }
    return 'ok';
  }, 300000);
})();
