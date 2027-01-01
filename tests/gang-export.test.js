// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through Exportera: formats that need a certain model, chosen in the list and downloaded with the button, and what the file then holds.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { walk, take, waitFor, wait, say } = D.require('tests/gang');
  void take; void waitFor; void wait; void say;
  const w = walk(test, 'export'); const { step, end } = w;
  const text = async (f) => new TextDecoder('latin1').decode(await f.blob.arrayBuffer());
  const unzip = async (f) => D.require('platform/storage/zip').readZip(f.blob);
  /** Exportera, the format by its name, and the button. */
  async function exported(g, ds, format) {
    await D.ensure(['export']); await g.show(ds, 'exportera'); for (const x of /** @type {any} */ (document.querySelectorAll('[data-format-more]'))) x.open = true; await g.choose('Format', format); const n = g.saved.length;
    await g.press('Exportera och ladda ned'); const f = await g.file(n, 60000); g.say(`the file ${f.name}, ${f.blob.size} bytes; the screen says: ${g.read('.dm-toast')} | ${g.read('[data-export-said]')}`); return f;
  }
  const own = async (file, format, name) => { const ds = await D.require('io/import').run(file, { format }, null, name); w.at.made.push(ds.id); return ds; };

  step('Förteckningen som PDF', async (assert, g) => {
    const model = await own(new File([D.require('tests/fixtures/ifc').ifcText({ walls: 4, doors: 3, spaces: 2 })], 'gang-hus.ifc'), 'model', 'Gånghuset');
    const [s, ql] = await D.ensure(['draw', 'export', 'recipes'], () => [D.require('analysis/schedule'), D.require('analysis/quantity-list')]);
    const list = await ql.create(model.id, s.template('doors'), 'Gångens dörrar', s.TOOL); w.at.made.push(list.id);
    const f = await exported(g, list, 'Förteckningen som PDF'); const pdf = await text(f);
    assert.ok(/\.pdf$/.test(f.name) && pdf.startsWith('%PDF'), f.name); const pages = (pdf.match(/\/Type\s*\/Page\b/g) || []).length; assert.ok(pages >= 1, 'pages');
    return `${f.name}, ${pages} page(s), ${list.rowCount} rows in the list`;
  });

  step('IFCX: lagrens filer som de kom', async (assert, g) => {
    const cls = (code) => ({ 'bsi::ifc::class': { code } }); const head = (id) => ({ id, ifcxVersion: 'ifcx_alpha', dataVersion: '1', author: 'Provet', timestamp: '2026-12-20T08:00:00Z' });
    const BASE = { header: head('ganghus'), imports: [], schemas: {}, data: [{ path: 'projekt', children: { Vagg: 'vagg' }, attributes: cls('IfcProject') }, { path: 'vagg', attributes: Object.assign(cls('IfcWall'), { brand: 'EI30' }) }] };
    const FIRE = { header: head('gangbrand'), imports: [{ uri: 'ganghus' }], data: [{ path: 'vagg', attributes: { brand: 'EI60' } }] };
    const files = [new File([JSON.stringify(FIRE, null, 3) + '\r\n'], 'brand.ifcx'), new File([JSON.stringify(BASE, null, 2) + '\n'], 'hus.ifcx')];
    const layered = await D.ensure(['import'], () => D.require('io/importers/ifcx-layers')); const ds = await own(layered.join(files), 'ifcx', 'Gångens IFC5');
    const f = await exported(g, ds, 'IFCX: lagrens filer som de kom (flera i en ZIP)'); const got = await unzip(f); assert.deepEqual(Object.keys(got).sort(), ['brand.ifcx', 'hus.ifcx']);
    for (const x of files) assert.equal(new TextDecoder().decode(got[x.name]), await x.text(), x.name + ' byte for byte'); return `${f.name} holds ${Object.keys(got).join(', ')}, byte for byte`;
  });

  step('IFC till Trafikverket', async (assert, g) => {
    const list = await D.ensure(['kontrollera', 'issues', 'ai-tools', 'import'], () => D.require('data/bridge-list'));
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'bro.ifc', storeys: [] }); const el = (cls, name) => m.add(`${cls}('${m.G()}',$,'${name}',$,$,#${m.place()},#${m.box()},$,$)`);
    const ids = [el('IFCBEAM', 'Balk 1'), el('IFCSLAB', 'Platta')]; m.contain(m.building, ids);
    const esc = (v) => String(v).replace(/[^\x20-\x7e]/g, (c) => '\\X\\' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
    m.properties(ids, 'Bro_Gang', Object.fromEntries(list.NAMES.map((n, i) => [esc(n), `IFCLABEL('${esc('värde ' + i)}')`])));
    const src = m.text().replace("'IFC4'", "'IFC4X3_ADD2'").replace(/IFCBUILDING\((.*?),\.ELEMENT\.,\$,\$,\$\)/, 'IFCBRIDGE($1,.ELEMENT.,$)'); const ds = await own(new File([src], 'bro.ifc'), 'model', 'Gångbron');
    const f = await exported(g, ds, 'IFC till Trafikverket (brolistans uppgifter i en grupp)'); const out = await text(f); assert.ok(/ISO-10303-21/.test(out) && /IFCBRIDGE/.test(out), 'an IFC file of a bridge');
    const plain = out.replace(/\\X2\\([0-9A-F]+)\\X0\\/g, (_m, x) => x.replace(/[0-9A-F]{4}/g, (h) => String.fromCharCode(parseInt(h, 16)))).replace(/\\X\\([0-9A-F]{2})/g, (_m, x) => String.fromCharCode(parseInt(x, 16))); const sets = plain.match(/IFCPROPERTYSET\([^;]*;/g) || []; const missing = list.NAMES.filter((n, i) => !new RegExp(`'${n}'[^;]*'värde ${i}'`).test(plain)); assert.equal(missing.join(), '', 'every fact'); return `${f.name}: ${sets.length} set(s) ${sets.map((x) => (/,'([^']*)',/.exec(x) || [])[1]).join(', ')}, ${list.NAMES.length} facts, none missing`;
  });

  step('Ändringarna sedan IFCX-filen, som ett IFCX-lager', async (assert, g) => {
    const engine = D.require('engines/ifcx'); if (!D.assets.peek(engine.NAME)) { try { await D.assets.loadVendorScript(D.assets.component(engine.NAME).file); } catch (_err) { return 'skipped: the IFCX reader is not in the release ZIP (F562 b)'; } await D.assets.loadText(engine.NAME); }
    const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0'); const cls = (code) => ({ 'bsi::ifc::class': { code } });
    const points = [[0, 0, 0], [4, 0, 0], [4, 0.2, 0], [0, 0.2, 0], [0, 0, 2.5], [4, 0, 2.5], [4, 0.2, 2.5], [0, 0.2, 2.5]]; const faceVertexIndices = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
    const doc = { header: { id: 'gang/house.ifcx', ifcxVersion: 'ifcx_alpha', dataVersion: '1.0.0', author: 'a@example.org', timestamp: '2026-12-17T00:00:00' }, imports: [{ uri: 'https://ifcx.dev/@standards.buildingsmart.org/ifc/core/ifc@v5a.ifcx' }, { uri: 'https://ifcx.dev/@openusd.org/usd@v1.ifcx' }], schemas: {}, data: [
      { path: id(1), children: { Site: id(2) }, attributes: cls('IfcProject') }, { path: id(2), children: { Building: id(3) }, attributes: cls('IfcSite') }, { path: id(3), children: { Storey: id(4) }, attributes: cls('IfcBuilding') }, { path: id(4), children: { Wall: id(5) }, attributes: cls('IfcBuildingStorey') },
      { path: id(5), children: { Body: id(6) }, attributes: Object.assign(cls('IfcWall'), { 'bsi::ifc::prop::IsExternal': true }) }, { path: id(6), attributes: { 'usd::usdgeom::mesh': { points, faceVertexIndices } } }] };
    const ds = await own(new File([JSON.stringify(doc)], 'gang.ifcx'), 'model', 'Gångens ändrade'); const model = D.require('data/model'); const datasets = D.require('data/datasets');
    const was = await model.original(ds.id); const text0 = new TextDecoder().decode(was.bytes); const changed = text0.replace(/(=IFCWALL\('[^']+',(?:\$|#\d+),)(?:'[^']*'|\$)/, "$1'Norra gangen'"); assert.ok(changed !== text0, 'the wall renamed');
    await model.replaceOriginal({ engine: (await datasets.ensureOpen(ds.id)).engine, datasetId: ds.id }, new TextEncoder().encode(changed), was.name);
    const f = await exported(g, ds, /^Ändringarna sedan IFCX-filen, som ett IFCX-lager/); const layer = JSON.parse(await f.blob.text()); const rows = layer.data || [];
    assert.ok(JSON.stringify(rows).includes('Norra gangen'), JSON.stringify(rows).slice(0, 500)); assert.ok(rows.every((r) => r.path === id(5)), 'only the wall: ' + rows.map((r) => r.path).join()); return `${f.name}: ${rows.length} row(s), ${JSON.stringify(rows).slice(0, 300)}`;
  });

  step('Tolkningsbilaga (Word)', async (assert, g) => {
    const sheet = D.require('tests/fixtures/plan-sheet'); const poly = (...b) => ({ type: 'Polygon', coordinates: [sheet.ring(.../** @type {[number, number, number, number]} */ (b)).map(([e, n]) => sheet.lonLat(e, n))] });
    await D.ensure(['recipes', 'bearbeta', 'raster', 'plan', 'export', 'import']); const work = D.require('data/plan-work'); const edit = D.require('data/plan-edit'); const cat = D.require('data/plan-catalog');
    const ds = await D.require('data/plan-new').createDetailed({ name: 'Stadsplan för kvarteret Gången', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumLagakraft: '1965-06-10' }); w.at.made.push(ds.id);
    const homes = (await cat.search('Bostäder', { typ: 'anvandning', current: true, limit: 50 })).find((e) => e.formulering === 'Bostäder'); const ORIGINAL = 'Med B betecknat område får användas endast för bostadsändamål.';
    await work.write(ds.id, { provisions: [{ id: 'b', kind: 'anvandning', mark: 'B', original: ORIGINAL, choice: 'current', entry: homes.uuid, turn: 'reworded' }, { id: 'o', kind: 'egenskap', original: 'Gränslinje ej avsedd att fastställas', choice: 'out', reason: 'Hör inte till planen' }] });
    await edit.addProvision(ds.id, { objekttyp: 'planomrade', geometry: poly(0, 0, 200, 150) }); await edit.addProvision(ds.id, Object.assign({ objekttyp: 'anvandning', geometry: poly(0, 0, 60, 150) }, work.specOf((await work.read(ds.id)).provisions[0], homes)));
    const f = await exported(g, ds, 'Tolkningsbilaga (Word)'); const got = await unzip(f); const said = new TextDecoder().decode(got['word/document.xml']).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const x of [ORIGINAL, 'Gränslinje ej avsedd att fastställas', 'Hör inte till planen', 'Bostäder']) assert.ok(said.includes(x), x + ' in ' + said.slice(0, 900)); return `${f.name}: ${said.slice(0, 500)}`;
  });
  end();
})();
