// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk with steps that are previewed and approved, each held against the file made: a hole's answer with the organisation, a hole left behind, ports' sizes, the flow along a
 * line of pipes, and a part taken out of a stock. The core runs in Python, so the walk is tried on the page with ?python=1 alone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { walk, take, waitFor, wait } = D.require('tests/gang'); const { file, draw, part, approve } = D.require('tests/gang-steps');
  const w = walk(test, 'approve', { python: true }); const { step, end } = w;
  const house = (o) => D.require('tests/fixtures/void-house').make(o);
  /** Three pipes in a line along z, 0.1 m wide, each with a port in both ends and joined; the last port says another size. */
  function pipes() {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'ledning.ifc' }); const ports = /** @type {number[][]} */ ([]); const els = /** @type {number[]} */ ([]); const ctx = Number(/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(m.text())?.[1]);
    ['A', 'B', 'C'].forEach((n, i) => {
      const at = m.place(1, 1, i * 2); const base = m.add(`IFCAXIS2PLACEMENT3D(#${m.add('IFCCARTESIANPOINT((0.,0.,0.))')},$,$)`); const ring = m.add(`IFCCIRCLEPROFILEDEF(.AREA.,$,#${m.add(`IFCAXIS2PLACEMENT2D(#${m.add('IFCCARTESIANPOINT((0.,0.))')},$)`)},0.05)`);
      const body = m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${m.add(`IFCEXTRUDEDAREASOLID(#${ring},#${base},#${m.add('IFCDIRECTION((0.,0.,1.))')},2.)`)}))`)}))`);
      const el = m.add(`IFCPIPESEGMENT('${m.G()}',$,'Ror ${n}',$,$,#${at},#${body},$,.RIGIDSEGMENT.)`); els.push(el);
      const own = [['Start', 0], ['End', 2]].map(([k, z]) => m.add(`IFCDISTRIBUTIONPORT('${m.G()}',$,'${n} ${k}',$,$,#${m.place(0, 0, Number(z), at)},$,.NOTDEFINED.,.PIPE.,.DOMESTICCOLDWATER.)`)); ports.push(own); m.add(`IFCRELNESTS('${m.G()}',$,$,$,#${el},(${own.map((p) => '#' + p).join()}))`);
    });
    m.contain(m.storeys[0], els); [[0, 1], [1, 2]].forEach(([a, b]) => m.add(`IFCRELCONNECTSPORTS('${m.G()}',$,$,$,#${ports[a][1]},#${ports[b][0]},$)`)); m.properties([ports[2][1]], 'Pset_DistributionPortTypePipe', { OuterDiameter: 'IFCPOSITIVELENGTHMEASURE(0.2)' }); return m.text();
  }
  /** Kontrollera hålförslagen pressed in the card of a model. */
  async function provisions(g, text, name, title) {
    const ds = await take(text, name, { format: 'model' }, title); w.at.made.push(ds.id); await wait(1500); await g.show(ds, 'kontrollera'); await wait(600); await D.require('tests/open-check').open(g.root, 'void-provisions'); await wait(500); await g.press('Kontrollera hålförslagen'); return ds;
  }

  step('När du svarar själv (Godkänn ett hålförslag)', async (assert, g) => {
    const made = house({}); const ds = await provisions(g, made.text, 'hal.ifc', 'Gångens hål'); await waitFor(() => g.seen(`[data-voidprov="${made.guids['Hål D1']}"]`).length, 60000, 'the provisions; ' + g.read('.dm-right')); g.say('the card: ' + g.read('.dm-right').slice(0, 900));
    if (!g.seen('[data-voidprov-firm]').length) await g.press('När du svarar själv'); await g.write(g.seen('[data-voidprov-firm]')[0], 'Gangbolaget AB'); const one = `[data-voidprov="${made.guids['Hål D1']}"]`; const open = g.seen(one)[0]; if (!g.seen(one + ' [data-voidprov-do="approved"]').length) await g.at(open.querySelector('button, summary') || open); await wait(300); await g.press('Godkänn', { inside: one }); await waitFor(() => g.shell.store.get().mode === 'rita', 20000, 'Rita'); const said = await approve(g, ds.id);
    const f = await file(ds.id); const [a] = f.of(/^IFCAPPROVAL$/); assert.ok(a && /'Godk/.test(a.args), 'the approval: ' + (a && a.args)); const rel = f.of(/^IFCRELASSOCIATESAPPROVAL$/).find((x) => f.refs(x.args).includes(a.id)); assert.ok(rel, 'tied'); const on = f.refs(rel.args).map((x) => f.all.get(x)).filter((x) => x && x.cls === 'IFCBUILDINGELEMENTPROXY' && x.args.includes(made.guids['Hål D1'])); assert.equal(on.length, 1, 'on the provision'); assert.ok(f.named(/^IFCORGANIZATION$/, 'Gangbolaget AB'), 'the organisation is in the file'); assert.equal(f.of(/^IFCAPPROVAL$/).length, 1); return `${a.args}; ${said}`;
  }, 900000);
  step('Ta bort hålet (ett tomt hål)', async (assert, g) => {
    const ds = await provisions(g, house({ cut: true, hole: 4, holeName: 'Hål 250 × 250 för KV1' }).text, 'tomt.ifc', 'Gångens tomma hål'); await waitFor(() => g.seen('[data-voidprov-holes]').length, 60000, 'the holes left; ' + g.read('.dm-right')); if (!g.seen('[data-voidprov-unhole]').length) await g.press(/^Tomma hål/); const before = await file(ds.id); assert.equal(before.of(/^IFCOPENINGELEMENT$/).length, 1); await g.press('Ta bort hålet'); await waitFor(() => g.shell.store.get().mode === 'rita', 20000, 'Rita'); const said = await approve(g, ds.id);
    const f = await file(ds.id); assert.deepEqual([f.of(/^IFCOPENINGELEMENT$/).length, f.of(/^IFCRELVOIDSELEMENT$/).length, f.of(/^IFCWALL$/).length, f.of(/^IFCBUILDINGELEMENTPROXY$/).length], [0, 0, 1, 2], 'the hole is gone, the wall and both proposals stand'); return said;
  }, 900000);
  step('Ange mått i hela modellen (Rördelar, Portar)', async (assert, g) => {
    const ds = await draw(g, w, pipes(), 'ledning.ifc', 'Gångens ledning'); await g.press('Lägg till'); await wait(300); g.say('the menu: ' + g.names('.dm-menu').join(' | ').slice(0, 900)); await g.press('Rördelar'); await wait(500); await g.choose('Gör', 'Portar'); await wait(300); await g.press('Ange mått i hela modellen'); const said = await approve(g, ds.id);
    const f = await file(ds.id); const sizes = f.of(/^IFCDISTRIBUTIONPORT$/).map((p) => { const sets = f.of(/^IFCRELDEFINESBYPROPERTIES$/).filter((r) => f.refs(r.args).includes(p.id)); const values = f.from(sets.map((r) => f.refs(r.args).pop() || 0)).filter((x) => /^IFCPROPERTYSINGLEVALUE$/.test(x.cls) && /Diameter/.test(x.args)).map((x) => x.args); return [(/'([ABC] (?:Start|End))'/.exec(p.args) || [])[1], values]; }); g.say('the ports: ' + JSON.stringify(sizes));
    assert.equal(sizes.length, 6); for (const [name, values] of sizes) { const want = name === 'C End' ? 0.2 : 0.1; const got = /** @type {string[]} */ (values).map((v) => Number((/\(([\d.E+-]+)\)/.exec(v) || [])[1])); assert.ok(got.length === 1 && Math.abs(got[0] - want) < 1e-6, `${name} is ${want}: ${JSON.stringify(values)}`); } return said;
  }, 900000);
  step('Flöde längs ledningen (portens kort)', async (assert, g) => {
    const ds = await draw(g, w, pipes(), 'flode.ifc', 'Gångens flöde'); await part(g, 'C End', /Nästling/); g.say('the port: ' + g.read('.dm-right').slice(0, 900) + ' // ' + g.names('.dm-right').join(' | ').slice(0, 700)); const field = await waitFor(() => g.seen('[data-record-field="FlowDirection"]')[0], 20000, 'the field'); const offers = (field.options || []).map((/** @type {any} */ o) => `${o.value}=${o.label}`); g.say('it offers ' + offers.join(' | ')); await g.choose(field, field.options.find((/** @type {any} */ o) => o.value === 'SOURCE').label); await g.press('Flöde längs ledningen'); const said = await approve(g, ds.id);
    const f = await file(ds.id); const flow = Object.fromEntries(f.of(/^IFCDISTRIBUTIONPORT$/).map((p) => [(/'([ABC] (?:Start|End))'/.exec(p.args) || [])[1], (/\.(SINK|SOURCE|SOURCEANDSINK|NOTDEFINED)\./.exec(p.args) || [])[1]])); assert.deepEqual(flow, { 'A Start': 'SINK', 'A End': 'SOURCE', 'B Start': 'SINK', 'B End': 'SOURCE', 'C Start': 'SINK', 'C End': 'SOURCE' }, 'out at the last end, so in at every start: ' + JSON.stringify(flow)); return said;
  }, 900000);
  step('Ta ut ur lagret (Loggbok, Återbruk)', async (assert, g) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'lager.ifc' }); const walls = [0, 1, 2].map((i) => m.add(`IFCWALL('${m.G()}',$,'Del ${i + 1}',$,$,#${m.place(i * 3, 0, 0)},#${m.box(2, 0.2, 2.5, true)},$,$)`)); m.contain(m.storeys[0], walls); const stock = m.add(`IFCINVENTORY('${m.G()}',$,'Lager A',$,$,.ASSETINVENTORY.,$,$,$,$,$)`); m.add(`IFCRELASSIGNSTOGROUP('${m.G()}',$,$,$,(#${walls[0]},#${walls[1]}),$,#${stock})`);
    const ds = await draw(g, w, m.text(), 'lager.ifc', 'Gångens lager'); await g.press('Data', { last: true }); await wait(300); await g.press('Loggbok', { inside: '.dm-menu' }); await wait(2500); g.say('the logbook: ' + g.names('.dm-right').join(' | ').slice(0, 1200)); if (!g.seen('[data-log-reuse-rows]').length) { await g.press(/^Återbruk/); await waitFor(() => g.seen('[data-log-reuse-rows]').length, 30000, 'the rows; ' + g.read('.dm-right').slice(-700)); } await g.press('Del 1', { inside: '[data-log-reuse-rows]' }); await wait(500); await g.press('Ta ut ur lagret'); await wait(500); g.say('the form: ' + g.read('[data-log-reuse]')); await g.press('Ta ut', { inside: '[data-log-reuse]' }); await wait(1200); if (!g.seen('[data-ai-preview]').length) { g.say('after: ' + g.names().join(' | ').slice(0, 1200)); await g.press(/^Visa (stegen|ändringarna|dem)/); }
    const said = await approve(g, ds.id); const f = await file(ds.id); const inv = f.of(/^IFCINVENTORY$/)[0]; const held = f.of(/^IFCRELASSIGNSTOGROUP$/).filter((r) => f.refs(r.args).includes(inv.id)).flatMap((r) => f.refs(r.args)).map((x) => f.all.get(x)).filter((x) => x && x.cls === 'IFCWALL').map((x) => (/'(Del \d)'/.exec(x.args) || [])[1]); assert.deepEqual(held, ['Del 2'], 'only the other is left in the stock'); assert.equal(f.of(/^IFCWALL$/).length, 3, 'and no part is gone'); return `${held.join()} left; events ${f.of(/^IFC(EVENT|TASK)$/).map((x) => x.args.slice(0, 120)).join(' ; ')}; ${said}`;
  }, 900000);
  end();
})();
