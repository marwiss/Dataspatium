// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * QR codes for elements, rooms and drawings (P-222): the link's form, that a code is only ever opened inside the app, that the model is
 * found by its name, its project or the element, the page of labels whose codes read back, and the code in a drawing's title block.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const link = D.require('data/deep-link');
  const datasets = D.require('data/datasets');
  const E = '1MergeCorpusGuid000008'; const P = '0MergeCorpusGuid000001';

  test('element qr: a link carries only a short name and GlobalIds after the #, and only the app\'s own links are taken', async (assert) => {
    const ds = { id: 'x1', shortName: 'huset', model: { projectGuid: P } };
    const url = link.linkOf(ds, { element: E, href: 'https://example.org/app/index.html?x=1#/hantera' });
    assert.equal(url, 'https://example.org/app/index.html#/bearbeta/' + encodeURIComponent(`huset?project=${P}&element=${E}`));
    assert.ok(link.linkOf(ds, { href: 'file:///C:/x/index.html' }).startsWith(link.HOME + '#/'), 'a file\'s path means nothing elsewhere');
    assert.ok(!link.linkOf(ds, { element: '"><b>', href: 'https://example.org/' }).includes('element'), 'only a GlobalId');
    const to = link.parse(url);
    assert.deepEqual(to, { mode: 'bearbeta', object: `huset?project=${P}&element=${E}` });
    assert.deepEqual(link.partsOf(to.object), { ref: 'huset', project: P, element: E });
    assert.equal(link.partsOf('huset'), null, 'an ordinary link is left as it was');
    // A link made to have many readings is answered at once.
    const t0 = performance.now(); assert.equal(link.partsOf('x?' + 'view='.repeat(4000) + '&&x'), null); assert.ok(performance.now() - t0 < 500, 'no search over every division');
    for (const other of ['https://example.org/', 'javascript:alert(1)', 'dataspatium-kp:abc', 'https://example.org/#/inhamta/opencde?server=https://evil.example', '']) assert.equal(link.parse(other), null, other);
    return 'ok';
  });

  test('element qr: the labels of a model\'s rooms read back as links that find the room, also in a copy with another name', async (assert) => {
    const qr = await D.ensure(['dela', 'kontrollera'], () => D.require('ui/share/element-qr'));
    const file = () => D.require('tests/fixtures/ifc').ifcFile({ walls: 2, spaces: true });
    const importer = D.require('io/import');
    const made = [];
    try {
      const house = await importer.run(file(), { format: 'model' }, null, 'Etiketthuset'); made.push(house.id);
      const labels = D.require('ui/bearbeta/element-labels');
      const rows = await D.require('data/element-ids').read(house.id, await labels.idsOf(house.id, 'rooms'));
      assert.ok(rows.length && rows.every((r) => r.cls === 'IfcSpace' && r.guid.length === 22), 'the rooms: ' + JSON.stringify(rows).slice(0, 200));
      const list = labels.linksOf(await datasets.get(house.id), rows);
      assert.ok(list.length === rows.length && list.every((x) => x.title && !x.title.includes('http')), 'the name beside the code, not the address');
      // The sheet as it is printed, its first label drawn and read; the smallest label's code too.
      let text = '';
      for (const sheet of ['3x8', '4x10']) {
        const svg = (await D.require('viz/element-labels').build(list.slice(0, 1), sheet)).pages[0];
        const url = URL.createObjectURL(new Blob([svg.replace(/width="210mm" height="297mm"/, 'width="2100" height="2970"')], { type: 'image/svg+xml' }));
        const img = new Image(); await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('the sheet')); img.src = url; });
        const c = document.createElement('canvas'); c.width = 700; c.height = 380; c.getContext('2d').drawImage(img, 0, 0); URL.revokeObjectURL(url);
        text = String(await qr.fromPicture(await new Promise((resolve) => c.toBlob(resolve, 'image/png'))));
        assert.equal(text, list[0].code, 'read from the sheet ' + sheet);
      }
      const parts = link.partsOf(link.parse(text).object);
      assert.equal(parts.element, rows[0].guid, 'the printed code reads back: ' + text);
      const all = [await datasets.get(house.id)];
      assert.deepEqual(await link.find(parts, all).then((g) => [g.dataset.id, g.element]), [house.id, rows[0].id]);
      const renamed = [Object.assign({}, all[0], { shortName: 'annat' })];
      const by = await link.find(Object.assign({}, parts, { project: all[0].model.projectGuid }), renamed);
      assert.ok(by.dataset && by.element === rows[0].id, 'a copy under another name is found by its project');
      assert.equal((await link.find(Object.assign({}, parts, { project: '' , ref: 'saknas' }), renamed)).dataset, null, 'not guessed without the project');
      assert.equal((await link.find(Object.assign({}, parts, { element: E }), all)).element, null, 'an element the model lacks');
      let shown = 0; const shell = { activate: async () => { shown++; }, openRoute: async () => { shown++; } };
      assert.equal(await qr.openText(shell, 'https://example.org/'), false); assert.equal(shown, 0, 'an address of another kind is never opened');
      assert.equal(await qr.openText(shell, text), true); assert.equal(shown, 2);

      // The drawing sheet's title block with the code, only when the drawing asks for it.
      const sheets = D.require('viz/model-sheets'); const planSheet = D.require('viz/plan-sheet');
      const plain = await sheets.sheetsOf(all[0], undefined, 0);
      const def = { format: D.require('data/model-drawings').FORMAT, drawings: [Object.assign({}, plain.drawings[0], { qr: true })] };
      const coded = await sheets.sheetsOf(all[0], def, 0);
      assert.ok(!plain.sheets[0].site.title.some((r) => r.qr) && coded.sheets[0].site.title.some((r) => Array.isArray(r.qr)), 'only when chosen');
      const svg = planSheet.build(coded.sheets[0]).pages[0];
      assert.ok(svg.includes(t('drawing.qr.text').split(' ')[0]) && svg.length > planSheet.build(plain.sheets[0]).pages[0].length, 'drawn on the sheet');
    } finally { for (const id of made) await datasets.remove(id); }
    return 'ok';
  }, 60000);

  test('element qr: a storey\'s label opens the storey, and what a label says can be typed instead of read (P-222)', async (assert) => {
    const qr = await D.ensure(['dela', 'kontrollera', 'bearbeta'], () => D.require('ui/share/element-qr'));
    const codes = D.require('ui/share/code-find'); const overlays = D.require('ui/overlays'); const ask = overlays.dialog.open; const labels = D.require('ui/bearbeta/element-labels');
    assert.deepEqual(['D-101', 'V:12', E, 'https://example.org/D-101', 'www.example.org', 'javascript:alert(1)', 'WIFI:S:x;;', 'dataspatium-kp:abc', 'a\nb', ''].map(codes.takes), [true, true, true, false, false, false, false, false, false, false]);
    let id = '';
    try {
      id = (await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2, spaces: true }), { format: 'model' }, null, 'Kodhuset')).id;
      const ds = await datasets.get(id); const { engine } = await datasets.ensureOpen(id); const read = D.require('data/element-ids').read;
      const storeys = await read(id, await labels.idsOf(id, 'storeys'));
      assert.deepEqual([storeys.length, storeys[0].cls], [2, 'IfcBuildingStorey']);
      const label = labels.linksOf(ds, storeys)[0];
      assert.deepEqual([label.title, label.typed], [storeys[0].name, storeys[0].guid]);
      const got = await link.find(link.partsOf(link.parse(label.code).object), [ds]);
      assert.deepEqual([got.element, got.storey], [storeys[0].id, storeys[0].name], 'shown alone by its name');
      // The GlobalId is printed whole, on two lines where the label is narrow, and typed with the space between them.
      const text = (await D.require('viz/element-labels').build([label], '4x10')).pages[0].replace(/<[^>]*>/g, '|');
      assert.ok(text.includes(`|${label.typed.slice(0, 11)}|`) && text.includes(`|${label.typed.slice(11)}|`), text);
      const walls = (await engine.exec("select id from data where typ = 'IfcWall' order by id"))[0].values.map((r) => Number(r[0]));
      const marks = await read(id, walls);
      assert.ok(marks[0].tag && marks[0].tag !== marks[1].tag, 'the walls have tags of their own'); assert.equal(labels.linksOf(ds, marks)[0].typed, marks[0].tag);
      await engine.exec(`insert into _properties (id, uppsattning, namn, varde, kalla) values (${walls[0]}, 'Pset_ManufacturerOccurrence', 'BarCode', 'V-77', 'element'), (${walls[1]}, 'Pset_ManufacturerOccurrence', 'BarCode', 'V-77', 'element')`);
      const typed = async (s) => (await codes.find(s, [ds])).hits.map((x) => x.id);
      assert.deepEqual([await typed(marks[0].tag.toLowerCase() + ' '), await typed('v-77'), await typed(marks[1].guid.slice(0, 11) + ' ' + marks[1].guid.slice(11)), await typed("' or 1=1 --")], [[walls[0]], walls.slice(0, 2), [walls[1]], []]);

      // The dialog: nothing typed is said, a mark opens its element, and a mark that two have asks which.
      const opened = []; const shell = { store: { get: () => ({ datasets: [ds], selectedId: id }) }, activate: async (m) => { opened.push(m); }, openRoute: async (r) => { opened.push(link.partsOf(r.object).element); } };
      let write = ''; let says = ''; let stayed = /** @type {any[]} */ ([]);
      overlays.dialog.open = (o) => new Promise((resolve) => {
        const body = o.body((v) => { body.remove(); resolve(v); }); document.body.appendChild(body);
        const hit = body.querySelector('[data-qr-hit="1"]'); if (hit) { says = body.textContent; hit.click(); return; }
        const field = body.querySelector('[data-qr-typed]'); const press = body.querySelector('[data-qr-typed-open]');
        press.click(); assert.equal(field.getAttribute('error'), t('qrscan.type.none'));
        field.value = write; press.click();
        // A code that nothing has is said beside what was typed, and the dialog stays (K37).
        if (write === 'finns-inte') (async () => { for (let i = 0; i < 200 && field.getAttribute('error') !== t('qrscan.unknown', { code: write }) && field.getAttribute('error') !== t('qrscan.other'); i++) await new Promise((r) => setTimeout(r, 20)); stayed = [body.isConnected, field.value, field.getAttribute('error') !== t('qrscan.type.none')]; body.remove(); resolve(false); })();
      });
      write = marks[0].tag; assert.equal(await qr.scan(shell), true);
      write = 'V-77'; assert.equal(await qr.scan(shell), true);
      assert.deepEqual(opened, ['bearbeta', marks[0].guid, 'bearbeta', marks[1].guid]);
      assert.ok(says.includes(t('qrscan.several.help', { n: 2, code: 'V-77' })), says);
      write = 'finns-inte'; assert.equal(await qr.scan(shell), false); assert.equal(opened.length, 4); assert.deepEqual(stayed, [true, 'finns-inte', true], 'said in the dialog, with what was typed still there');
    } finally { overlays.dialog.open = ask; if (id) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);
})();
