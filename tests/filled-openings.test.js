// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two fillings of one opening (P-2546): a window that is demolished with the wall that bricks its hole up, and a new window with the piece of
 * wall that is taken out for it. What the app's own readers make of them: the table and the colours by status, the drawings of each phase, the
 * clashes, the quantities, the envelope and the way between rooms, and what IfcOpenShell reads (with `?python=1`). Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixture = D.require('tests/fixtures/filled-openings');
  const datasets = D.require('data/datasets');
  const opened = async () => { const made = fixture.make(); return { ids: made.ids, ds: await D.require('io/import').run(made.file, { format: 'model' }, null, 'Ombyggnad') }; };
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };

  test('Two fillings of one opening: the table, the colours, the quantities and the envelope read each by its own Status (P-2546)', async (t) => {
    const { ds, ids } = await opened(); const standing = D.require('data/element-standing');
    try {
      const { engine } = await datasets.ensureOpen(ds.id); const ask = standing.askOf(engine);
      const rows = (await ask(`select namn, vaning from data where id in (${Object.values(ids).join(',')}) and typ in ('IfcWall', 'IfcWindow')`)).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      t.deepEqual(rows, [['Bit Hal', 'Plan 1'], ['Bit Igen', 'Plan 1'], ['Fonster Hal', 'Plan 1'], ['Fonster Igen', 'Plan 1'], ['Vagg', 'Plan 1']], 'a row each, on the storey');
      const gone = await standing.among(ask, standing.GONE);
      t.deepEqual([ids['Fonster Igen'], ids['Bit Hal'], ids['Bit Igen'], ids['Fonster Hal'], ids.Vagg].map((x) => gone.has(x)), [true, true, false, false, false], 'the window that goes and the piece taken out');
      const { legend } = await D.require('data/model-status').of(ds.id); const n = Object.fromEntries(legend.map((l) => [l.status, l.n])); t.ok(n.NEW >= 2 && n.DEMOLISH >= 2 && n.EXISTING === 1, JSON.stringify(n));
      // The finished wall: what the host has left and what the hole is bricked up with.
      const volume = await ask("select q.id, q.varde from _quantities q where q.namn = 'NetVolume'"); const left = volume.filter(([id]) => !gone.has(Number(id))).reduce((sum, [, v]) => sum + Number(v), 0); t.ok(Math.abs(left - 5.1) < 1e-6, String(left));
      const env = await D.require('analysis/energy').envelopeOf(ds.id); t.deepEqual([env.gone, Math.round(env.elements.filter((e) => /WALL/i.test(e.typ || e.cls || '')).reduce((sum, e) => sum + e.area, 0) * 100) / 100], [2, 17], JSON.stringify(env.elements));
      const climate = D.require('analysis/climate'); const decided = climate.decide(await climate.gather(ds.id)); t.deepEqual(decided.elements.map((e) => e.namn).filter((x) => /^(Vagg|Bit|Fonster)/.test(x)).sort(), ['Bit Igen', 'Fonster Hal'], 'the climate counts what is new');
    } finally { await datasets.remove(ds.id, { quiet: true }); }
  }, 60000);

  test('Two fillings of one opening: the drawings of each phase show the right one, and one after the demolition neither (P-2546)', async (t) => {
    const { ds, ids } = await opened();
    try {
      const drawings = D.require('data/model-drawings'); const phases = ['', 'demolition', 'after', 'new']; t.deepEqual(drawings.PHASES, phases);
      await drawings.write(ds.id, { drawings: phases.map((phase) => ({ kind: 'plan', storey: 'Plan 1', cut: 1.5, phase })) });
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const got = await sheets.sheetsOf(await datasets.get(ds.id));
      t.deepEqual(got.sheets.map((x) => x.facts.cut), [5, 3, 1, 3], 'everything; the wall, the old window and the piece that goes; the wall alone; the wall, the piece that is new and the new window');
      const words = got.sheets.map((x) => D.require('viz/plan-sheet').build(x).pages[0].replace(/<[^>]+>/g, '').replace(/\s+/g, '')); const say = D.require('ui/i18n').t;
      t.ok(words[2].includes(D.require('platform/text').escapeHtml(say('drawing.decl.phase.after')).replace(/\s+/g, '')), 'the sheet says that it is after the demolition');
      t.deepEqual(['NEW', 'EXISTING', 'DEMOLISH', 'TEMPORARY', ''].map((status) => sheets.shows({ status }, 'after')), [false, true, false, false, true]); t.ok(ids.Vagg > 0);
    } finally { await datasets.remove(ds.id, { quiet: true }); }
  }, 90000);

  test('Two fillings of one opening: nothing clashes with what stands in the same hole at another time (P-2546)', async (t) => {
    const { ds } = await opened();
    try {
      const clash = await D.ensure(['draw'], () => D.require('analysis/clash')); const all = await clash.run({ a: { datasetId: ds.id }, b: { datasetId: ds.id }, mode: 'intersection', tolerance: 0.002 });
      t.deepEqual(all.clashes.map((c) => [c.a.namn, c.b.namn]), [], 'the old window and the bricks, the new window and the piece, and the wall around them');
    } finally { await datasets.remove(ds.id, { quiet: true }); }
  }, 90000);

  test('Two fillings of one opening: a door is found between its rooms whichever filling is written last (P-2546)', async (t) => {
    const step = D.require('data/ifc-step'); const base = D.require('tests/fixtures/small-ifc');
    for (const last of ['door', 'wall']) {
      const s = base.start({}); const room = (name, x) => s.add(`IFCSPACE('${s.G()}',$,'${name}',$,$,#${s.place(x)},#${s.box(3, 3, 2.5)},$,.ELEMENT.,.INTERNAL.,$)`); const rooms = [room('A', -1.6), room('B', 1.6)]; s.aggregate(s.storeys[0], rooms);
      const w = s.add(`IFCWALL('${s.G()}',$,'V',$,$,#${s.place()},#${s.box(0.2, 3, 2.5)},$,.SOLIDWALL.)`); const o = s.add(`IFCOPENINGELEMENT('${s.G()}',$,'O',$,$,#${s.place()},#${s.box(0.4, 1, 2)},$,.OPENING.)`); s.add(`IFCRELVOIDSELEMENT('${s.G()}',$,$,$,#${w},#${o})`);
      const door = s.add(`IFCDOOR('${s.G()}',$,'D',$,$,#${s.place()},#${s.box(0.1, 1, 2)},$,2.,1.,.DOOR.,$,$)`); const bit = s.add(`IFCWALL('${s.G()}',$,'Bit',$,$,#${s.place()},#${s.box(0.2, 1, 2)},$,.SOLIDWALL.)`);
      for (const x of last === 'door' ? [bit, door] : [door, bit]) s.add(`IFCRELFILLSELEMENT('${s.G()}',$,$,$,#${o},#${x})`); s.contain(s.storeys[0], [w, door, bit]);
      for (const r of rooms) s.add(`IFCRELSPACEBOUNDARY('${s.G()}',$,'2ndLevel','2a',#${r},#${o},$,.PHYSICAL.,.INTERNAL.)`);
      const got = await step.graphAsk('rooms', 'filled-' + last, async () => new Uint8Array(await s.file().arrayBuffer()), {}); t.deepEqual(got.doors.map((d) => [d.n, d.rooms.length]), [['D', 2]], last + ' written last');
    }
  });

  test('Two fillings of one opening: IfcOpenShell reads the volumes, the statuses and the relations, and finds no fault (P-2546)', async (t) => {
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const { ds } = await opened(); const { bridge } = D.require('data/python-bridge');
    try {
      const res = await bridge.run(['import ifcopenshell.geom, ifcopenshell.util.shape as sh, ifcopenshell.util.element as ue, ifcopenshell.validate as va, json', `m = dm_ifc(${JSON.stringify(ds.name)})`, 's = ifcopenshell.geom.settings()',
        "v = {e.Name: [round(sh.get_volume(ifcopenshell.geom.create_shape(s, e).geometry), 3), (ue.get_pset(e, 'Pset_%sCommon' % e.is_a()[3:], 'Status') or [''])[0], [r.RelatingOpeningElement.Name for r in e.FillsVoids]] for e in m.by_type('IfcElement') if not e.is_a('IfcOpeningElement')}",
        'lg = va.json_logger(); va.validate(m, lg, express_rules=False)', "print('SVAR' + json.dumps([v, len(lg.statements), sorted(len(o.HasFillings) for o in m.by_type('IfcOpeningElement')), getattr(ifcopenshell.geom.create_shape, 'dm_odd', None)]))"].join('\n'));
      const line = res.entries.filter((/** @type {any} */ e) => e.kind === 'stdout').map((/** @type {any} */ e) => String(e.text || '')).join('').split('SVAR')[1]; t.ok(!!line, JSON.stringify(res.entries).slice(0, 600)); const [v, faults, fills, odd] = JSON.parse(line.split('\n')[0]);
      t.deepEqual(v.Vagg, [4.8, 'EXISTING', []]); t.deepEqual([v['Bit Igen'], v['Bit Hal']], [[0.3, 'NEW', ['Oppning Igen']], [0.3, 'DEMOLISH', ['Oppning Hal']]]); t.deepEqual([v['Fonster Igen'], v['Fonster Hal']], [[0.1, 'DEMOLISH', ['Oppning Igen']], [0.1, 'NEW', ['Oppning Hal']]]); t.deepEqual([faults, fills], [0, [2, 2]]); if (odd !== null) console.log(`DATASPATIUM-LOG: ${odd} drawings of shapes left out in this session of Python (P-3063)`);
    } finally { await datasets.remove(ds.id, { quiet: true }); }
  }, 240000);
})();
