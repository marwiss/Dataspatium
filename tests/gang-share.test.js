// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through Dela and what goes there: the package and its choices, the share menu, the linked container, a drawing as a map layer and an environmental declaration taken in.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { walk, take, waitFor, wait, say } = D.require('tests/gang');
  void take; void waitFor; void wait; void say;
  const w = walk(test, 'share'); const { step, end } = w;
  const csv = 'id;namn;antal\n1;Ek;3\n2;Al;5\n3;Bok;7\n4;Alm;11\n'; let table = /** @type {any} */ (null);
  const unzip = async (blob) => D.require('platform/storage/zip').readZip(blob);
  const tab = async (g, name) => { await g.show(table, 'dela'); if (name === 'Delningsmeny') { await g.press('Fler alternativ', { inside: '.dm-center [data-share-who]' }); await wait(150); await g.press(/^Delningsmeny/, { inside: '.dm-menu' }); } else await g.press(name); await wait(300); };
  const made = async () => { if (!table) { table = await take(csv, 'trad.csv', {}, 'Gångens träd'); w.at.made.push(table.id); } return table; };
  /** The package made with switches turned by their names, and what is in it. */
  async function bundle(assert, g, turn) {
    await made(); await tab(g, 'Någon med appen (paket)'); g.say('Paket shows: ' + g.names('.dm-center').join(' | ')); await g.press(/^Skapa paket/, { inside: '.dm-center' }); await waitFor(() => g.top(), 8000, 'the dialog'); g.say('the dialog: ' + g.read());
    if (g.names().includes('Avmarkera alla')) await g.press('Avmarkera alla'); await turn(g); const n = g.saved.length; await g.press('Skapa paket');
    for (let i = 0; i < 100 && g.saved.length === n; i++) { if (g.top() && g.names().includes('Fortsätt')) { g.say('the review: ' + g.read().slice(0, 400)); await g.press('Fortsätt'); } await wait(150); }
    const f = await g.file(n); const files = await unzip(f.blob); g.say(`${f.name}: ${Object.keys(files).join(', ')}`); return { f, files };
  }

  step('Även som datapaket (CSV) för andra program', async (assert, g) => {
    const { files } = await bundle(assert, g, async () => { await g.press('Fler alternativ', { inside: 'dialog[open]' }); await g.press('Även som datapaket (CSV) för andra program'); });
    const names = Object.keys(files); const pack = names.find((x) => /datapackage\.json$/.test(x)); assert.ok(pack, names.join()); const table1 = names.find((x) => /\.csv$/.test(x)); const said = new TextDecoder().decode(files[String(table1)]);
    assert.ok(said.includes('Alm') && said.trim().split(/\r?\n/).length === 5, said); return `${pack}, ${table1}: ${said.trim().split(/\r?\n/).length - 1} rows`;
  });
  step('Bara urvalet i den datamängden', async (assert, g) => {
    await made(); await D.ensure(['recipes', 'bearbeta']); await g.show(table, 'bearbeta'); await waitFor(() => D.require('data/selection'), 5000, 'x');
    D.require('data/selection').set({ datasetId: table.id, rowids: [2, 4], source: 'gang' }); await wait(200);
    const { f, files } = await bundle(assert, g, async () => { await g.press(/^Bara urvalet \(2\) i den datamängden/); }); w.at.g.say(Object.keys(files).join());
    void f; const file = Object.keys(files).find((x) => /\.sqlite$|\.db$/.test(x)); assert.ok(file, 'a table in ' + Object.keys(files).join());
    const raw = new TextDecoder('latin1').decode(files[String(file)]); g.say('holds Al ' + raw.includes('Alm') + ', Bok ' + raw.includes('Bok') + ', Ek ' + /\bEk\b/.test(raw)); assert.ok(raw.includes('Alm') && !raw.includes('Bok'), 'only the selected rows, and nothing left of the others in the file'); return 'only the two chosen rows';
  });
  step('Sparade listor, Sparade skript och mönster', async (assert, g) => {
    await made(); const idb = D.require('platform/storage/idb'); await D.require('data/lists').save({ name: 'Gångens lista', datasetId: table.id, kind: 'search', text: 'Al' }); await idb.putScript({ id: 'gang-skript', name: 'Gångens skript', language: 'r', code: 'summary(1)', updatedAt: new Date().toISOString() });
    const on = await bundle(assert, g, async () => {}); const off = await bundle(assert, g, async () => { if (!g.names().includes('Sparade listor')) await g.press(/^Diagram, mallar, skript och listor/, { inside: 'dialog[open]' }); await g.press('Sparade listor'); await g.press('Sparade skript och mönster'); });
    const m = (x) => { const k = Object.keys(x.files).find((y) => /manifest|bundle|workspace/.test(y)); return k ? new TextDecoder().decode(x.files[k]).slice(0, 700) : ''; }; const has = (/** @type {any} */ o, /** @type {string} */ dir) => Object.keys(o.files).filter((k) => k.startsWith(dir + '/')).length; g.say(m(on)); assert.ok(has(on, 'lists') >= 1 && has(on, 'scripts') >= 1 && !has(off, 'lists') && !has(off, 'scripts'), `on ${Object.keys(on.files).join(', ')} || off ${Object.keys(off.files).join(', ')}`); return `on: ${Object.keys(on.files).join(', ')} || off: ${Object.keys(off.files).join(', ')}`;
  });
  step('Spara fil (delningsmenyn)', async (assert, g) => {
    await made(); const had = Object.getOwnPropertyDescriptor(navigator, 'canShare'); Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
    try { await tab(g, 'Delningsmeny'); g.say('the menu: ' + g.read()); const n = g.saved.length; await g.press('Spara fil'); for (let i = 0; i < 60 && g.saved.length === n; i++) { if (g.top() && g.names().includes('Fortsätt')) await g.press('Fortsätt'); await wait(150); } const f = await g.file(n); return `${f.name}, ${f.blob.size} bytes: ${(await f.blob.text()).slice(0, 80)}`; }
    finally { if (had) Object.defineProperty(navigator, 'canShare', had); else delete /** @type {any} */ (navigator).canShare; }
  });
  step('Välj ISO:s filer, Ta bort valet', async (assert, g) => {
    await made(); await tab(g, 'Någon med appen (paket)'); await g.press(/Länkad container/); await waitFor(() => g.top(), 8000, 'the dialog'); g.say('the dialog: ' + g.read());
    // A browser opens its own window for files: the press is real, and the files are then put in the field the window fills.
    let asked = 0; const input = g.top().querySelector('[data-icdd-ontology-file]'); const real = input.click; input.click = () => { asked++; }; await g.press('Välj ISO:s filer'); assert.equal(asked, 1, 'the browser is asked for files'); input.click = real;
    const onto = (name) => new File([`<?xml version="1.0"?><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:owl="http://www.w3.org/2002/07/owl#"><owl:Ontology rdf:about="https://standards.iso.org/iso/21597/-1/ed-1/en/${name}"/></rdf:RDF>`], name + '.rdf');
    const give = (files) => { const dt = new DataTransfer(); for (const f of files) dt.items.add(f); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); };
    give([onto('Container'), new File(['x'], 'fel.rdf')]); await wait(300); g.say('after one and a wrong one: ' + g.read('[data-icdd-ontologies]')); assert.ok(/Linkset\.rdf fattas/.test(g.read('[data-icdd-ontologies]')) && g.read('[data-icdd-ontologies]').includes('fel.rdf'), 'what is missing and what was refused');
    give([onto('Linkset')]); await wait(300); assert.ok(/Container\.rdf.*Linkset\.rdf läggs in/.test(g.read('[data-icdd-ontologies]')), g.read('[data-icdd-ontologies]')); await g.press('Ta bort valet'); const left = g.read('[data-icdd-ontologies]'); assert.ok(!/läggs in/.test(left), left); return left;
  });
  step('Bara lager som visas', async (assert, g) => {
    const rec = (layer, x) => ['0', 'LINE', '8', layer, '10', String(x), '20', '6580000', '30', '0', '11', String(x + 10), '21', '6580000', '31', '0'].join('\n'); const dxf = ['0', 'SECTION', '2', 'ENTITIES', rec('VAGG', 150000), rec('VAGG', 150020), rec('DORR', 150040), '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
    const ds = await take(dxf, 'ritning.dxf', { format: 'model' }, 'Gångens ritning'); w.at.made.push(ds.id); await g.show(ds, 'bearbeta'); await wait(1500); g.say('the drawing shows: ' + g.names().join(' | '));
    if (!g.names().some((x) => /^DORR/.test(x))) await g.press('Visning och filter'); // the panel remembers what was unfolded
    await wait(400); g.say('the section: ' + g.read('.dm-right')); g.say('layers: ' + g.names('.dm-right').join(' | ') + ' // ' + g.names('.dm-left').join(' | ')); await g.press(/^DORR/); await wait(300); if (!g.names('.dm-right').includes('Gör till kartlager')) { await g.press('Modellen', { inside: '.dm-right' }); await wait(300); } await g.press('Gör till kartlager'); await g.says('Bara lager som visas');
    await g.choose("Ritningens koordinatsystem", /SWEREF 99 18 00/); await g.press('Gör kartlager'); const t = await waitFor(() => { const x = g.read('.dm-toast'); return /skapades med/.test(x) ? x : ''; }, 20000, 'the layer'); const got = await waitFor(() => g.shell.store.get().datasets.find((d) => d.name === 'Gångens ritning, kartlager'), 10000, 'the layer in the list; ' + t); if (got) w.at.made.push(got.id); assert.equal(got && got.rowCount, 2, t); return t;
  });
  step('ILCD+EPD', async (assert, g) => {
    const epd = D.require('tests/fixtures/epd-files'); await g.mode('inhamta'); const before = new Set(g.shell.store.get().datasets.map((d) => d.id));
    await g.takeIn([new File([epd.xml({ name: 'Gångens skiva' })], 'skiva.xml', { type: 'text/xml' })]).catch((e) => g.say('takeIn: ' + e.message)); g.say('the import shows: ' + g.read().slice(0, 900) + ' // ' + g.read('.dm-right').slice(0, 600));
    const ds = await waitFor(() => g.shell.store.get().datasets.find((d) => !before.has(d.id)), 20000, 'the dataset; the screen says ' + g.read().slice(0, 500)); w.at.made.push(ds.id); const cols = (await D.require('data/datasets').columns(ds.id)).map((c) => c.name); const rows = await D.require('data/datasets').allRows(ds.id);
    const row = rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]]))); g.say(JSON.stringify(row).slice(0, 900)); const of = (/** @type {string} */ name, /** @type {string} */ m) => row.filter((r) => r.indikator === name).map((r) => r[m]).filter((v) => v !== null); g.say('GWP: ' + JSON.stringify(row.filter((r) => /GWP/.test(r.indikator)).map((r) => [r.indikator, r.scenario, r.a1_a3, r.a4, r.c3, r.c4, r.d]))); assert.deepEqual([of('PERT', 'a1_a3'), of('PENRT', 'a1_a3')], [[20], [180]], 'what the declaration says'); return `${ds.name}: ${rows.length} rows, columns ${cols.join(', ')}`;
  });
  end();
})();
