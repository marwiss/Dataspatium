// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An environmental product declaration laid on a type or a material (P-2444): the declared unit met by what the elements hold, the steps
 * in IFC's own places, the way from Inhämta to Ändringar, and the sets written by Python and read back by the climate tools. Made-up values.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium; const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, label, ms = 15000) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  const load = () => D.ensure(['epd'], () => D.require('analysis/epd-fit')); const F = () => D.require('tests/fixtures/epd-files');
  const read = (xml, flow) => { const E = D.require('data/epd-file'); return flow ? E.treeOf(flow).then((root) => E.read(xml, { flow: new Map([[F().FLOW, root]]) })) : E.read(xml); };
  const near = (a, b) => Math.abs(a - b) <= Math.abs(b) * 1e-9;

  /** Two walls of a type, all of one material, and one of two materials, in IFC 4.3 with a unit of energy. */
  function house() {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'epd.ifc', units: (add) => [add('IFCSIUNIT(*,.ENERGYUNIT.,.KILO.,.JOULE.)')] });
    const wall = (name, x, long) => m.add(`IFCWALL('${m.G()}',$,'${name}',$,$,#${m.place(x)},#${m.box(long, 0.1, 3)},$,.STANDARD.)`); const [a, b, c] = ['A', 'B', 'C'].map((n, i) => wall(n, i * 6, n === 'B' ? 2 : 4)); m.contain(m.storeys[0], [a, b, c]);
    m.quantities([a], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 1.2], NetSideArea: ['AREA', 12] }); m.quantities([b], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 0.6], NetSideArea: ['AREA', 6] }); m.quantities([c], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 1.2], NetSideArea: ['AREA', 12] });
    const guid = m.G(); const type = m.add(`IFCWALLTYPE('${guid}',$,'Skivvägg',$,$,$,$,$,$,.STANDARD.)`); m.add(`IFCRELDEFINESBYTYPE('${m.G()}',$,$,$,(#${a},#${b}),#${type})`);
    const board = m.add("IFCMATERIAL('Skiva',$,$)"); const wool = m.add("IFCMATERIAL('Ull',$,$)"); m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,(#${a},#${b}),#${board})`);
    const set = m.add(`IFCMATERIALLAYERSET((#${m.add(`IFCMATERIALLAYER(#${board},0.05,$,$,$,$,$)`)},#${m.add(`IFCMATERIALLAYER(#${wool},0.05,$,$,$,$,$)`)}),$,$)`); m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,(#${c}),#${set})`);
    return { file: new File([m.text().replace("(('IFC4'))", "(('IFC4X3_ADD2'))")], 'epd.ifc'), guid };
  }

  test('epd fit: the declared unit is met directly, else by a density or a thickness that is known, and never without', async (t) => {
    const fit = await load(); const f = F(); const held = [{ m3: 1.2, m2: 12, kg: null, st: null }];
    const area = await read(f.xml(), f.flow()); t.deepEqual(fit.fit(area, held, {}), { unitId: 'm2', amount: 1, via: [], held: true, needs: [] });
    const mass = await read(f.xml(), f.flow({ units: [[f.MASS, 1000]] })); t.deepEqual(fit.fit(mass, held, {}).needs, ['density'], 'kg against m³');
    const by = fit.fit(mass, held, { density: 500, from: { density: 'model' } }); t.deepEqual([by.unitId, by.amount, by.via], ['m3', 2, [{ key: 'density', value: 500, from: 'model' }]]);
    const own = await read(f.xml(), f.flow({ units: [[f.MASS, 1]], material: [['gross density', 'kg/m^3', 800]] })); const got = fit.fit(own, held, { density: 500 }); t.ok(near(got.amount, 1 / 800) && got.via[0].from === 'file', 'the file\'s own goes first: ' + JSON.stringify(got));
    const thick = await read(f.xml(), f.flow()); t.deepEqual(fit.fit(thick, [{ m3: 2, m2: null, kg: null, st: null }], {}).needs, ['thickness']); t.ok(near(fit.fit(thick, [{ m3: 2, m2: null, kg: null, st: null }], { thickness: 0.05 }).amount, 0.05));
    t.deepEqual(fit.fit(await read(f.xml()), held, {}).needs, ['unit'], 'the XML alone says no unit'); t.equal(fit.fit(await read(f.xml()), held, { unit: { id: 'm2', amount: 1 } }).held, true);
    const bare = fit.fit(area, [{ m3: null, m2: null, kg: null, st: null }], {}); t.deepEqual([bare.needs, bare.held, bare.unitId], [['quantity'], false, 'm2']);
    const piece = await read(f.xml(), f.flow({ units: [[f.PIECES, 1]] })); t.equal(fit.fit(piece, [{ m3: null, m2: null, kg: null, st: 1 }], {}).unitId, 'st'); t.deepEqual(fit.fit(piece, [{ m3: null, m2: null, kg: 5, st: null }], {}).needs, ['piece']);
  });
  test('epd fit: only what IFC\'s indicators mean is written, and nothing that is missing', async (t) => {
    const fit = await load(); const f = F(); const names = (list) => list.map((x) => x.name);
    const a2 = await read(f.xml({ values: Object.assign({}, f.A2) })); const values = fit.valuesOf(a2, { indicator: 'GWP-fossil' });
    t.deepEqual(names(values), ['ClimateChange', 'TotalPrimaryEnergyConsumption', 'WaterConsumption', 'HazardousWaste', 'RenewableEnergyConsumption', 'NonRenewableEnergyConsumption']); t.deepEqual(values.slice(0, 2).map((x) => x.value), [14, 200]);
    t.deepEqual(names(fit.valuesOf(await read(f.xml({ values: f.A1 })), { indicator: 'GWP' })), ['ClimateChange', 'RenewableEnergyConsumption', 'AtmosphericAcidification'], 'no total without the other half');
    t.deepEqual(fit.laterOf(a2, { amount: 2 }, { indicator: 'GWP-total' }), { c1: 0.25, c3: 1, c4: 0.125, d1: -1.5 });
  });

  test('epd fit: a type gets one set, its elements their own values, and the material is written where it is all there is', async (t) => {
    const fit = await load(); const h = house(); const datasets = D.require('data/datasets'); let id = '';
    try {
      id = (await D.require('io/import').run(h.file, { format: 'model' }, null, 'EPD-hus')).id; const model = await fit.read(id); const f = F(); const epd = await read(f.xml(), f.flow());
      t.deepEqual([model.mass, model.energy, model.types.map((x) => [x.name, x.ids.length]), model.materials.map((x) => [x.name, x.ids.length, x.mixed.length])], [1, 0.001, [['Skivvägg', 2]], [['Skiva', 2, 1], ['Ull', 0, 1]]]);
      const type = model.types[0]; const fitted = fit.fit(epd, type.ids.map((e) => model.held.get(e)), {}); const out = fit.stepsOf(epd, model, type, fitted, { indicator: 'GWP-fossil', whole: true, about: 'Om' });
      t.deepEqual(out.steps.map((s) => s.tool), ['set_properties', 'set_properties', 'set_properties', 'set_document']); t.deepEqual(out.steps[0].args.ids, [h.guid]); const props = Object.fromEntries(out.steps[0].args.properties.map((p) => [p.name, p.value]));
      t.deepEqual(props, { FunctionalUnitReference: 'PÅ-0001', IndicatorsUnit: 'm2', LifeCyclePhase: 'PRODUCTION', ClimateChangePerUnit: 14, TotalPrimaryEnergyConsumptionPerUnit: 200000, WaterConsumptionPerUnit: 0.3, HazardousWastePerUnit: 0.01, RenewableEnergyConsumptionPerUnit: 20000, NonRenewableEnergyConsumptionPerUnit: 180000 });
      t.deepEqual(out.steps.slice(1, 3).map((s) => [s.args.pset, s.args.properties[0].value]).sort((a, b) => a[1] - b[1]), [['Pset_EnvironmentalImpactValues', 84], ['Pset_EnvironmentalImpactValues', 168]]);
      t.deepEqual(out.steps[3].args, { ids: [h.guid], name: 'EPD ' + epd.name, identification: 'PÅ-0001', location: 'https://exempel.invalid/epd/1', description: 'Om' });
      const wool = model.materials.find((x) => x.name === 'Ull'); t.deepEqual(fit.stepsOf(epd, model, wool, fitted, { indicator: 'GWP-fossil', whole: true }).steps, [], 'nothing on an element of several materials');
      t.deepEqual(model.materials.find((x) => x.name === 'Skiva').target, [h.guid], 'the type, since all of it is the material');
      t.deepEqual(fit.stepsOf(epd, Object.assign({}, model, { schema: 'IFC2X3' }), type, fitted, { indicator: 'GWP-fossil', whole: true }).steps.map((s) => s.tool), ['set_document'], 'IFC2X3 has no such sets');
      t.deepEqual(fit.stepsOf(epd, Object.assign({}, model, { energy: null }), type, fitted, { indicator: 'GWP-fossil' }).left.length, 3, 'no energy without its unit');
    } finally { if (id) await datasets.remove(id).catch(() => {}); }
  }, 60000);

  test('epd: from the ZIP in Inhämta to the steps in Ändringar', async (t) => {
    await load(); const f = F(); const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]); const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    const idb = D.require('platform/storage/idb'); const KEYS = ['klimat:epd', 'klimat:livscykel:material']; const kept = {}; for (const k of KEYS) kept[k] = await idb.getSetting(k, null); const press = (el) => (el.querySelector('button') || el).click();
    try {
      const model = await D.require('io/import').run(house().file, { format: 'model' }, null, 'EPD-hus'); made.push(model.id);
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); const before = new Set((await datasets.list('all')).map((d) => d.id)); await shell.activate('inhamta');
      const zip = await f.zip({ 'processes/x.xml': f.xml({ name: 'Skiva <img src=x onerror=alert(1)>'.replace(/</g, '&lt;').replace(/>/g, '&gt;'), valid: '2020', values: Object.assign({}, f.A2) }), 'flows/y.xml': f.flow() });
      (await until(() => root.querySelector('.dm-center dm-dropzone'), 'the drop zone')).dispatchEvent(new CustomEvent('dm-files', { detail: { files: [zip] }, bubbles: true }));
      const facts = await until(() => root.querySelector('[data-import-epd] [data-epd-facts]'), 'what the file says'); const said = facts.textContent;
      t.ok(said.includes('<img src=x') && !facts.querySelector('img'), 'a name is text: ' + said); t.ok(facts.querySelector('[data-epd-warning="expired"]'), 'expired is said'); const values = root.querySelector('.dm-center [data-epd-values]'); t.equal(values.querySelector('[data-epd-missing]').getAttribute('data-epd-missing'), 'A5 B1 B2 B3 B4 B5 B6 B7 C2');
      t.ok(!/epd\.[a-z]/.test(said.replace(/exempel\.invalid\/epd/g, '')), said); const row = values.querySelector('[data-epd-stage="C4"]').textContent; t.ok(row.includes('0,25') && row.includes(D.t('epd.none')), 'missing, not nothing: ' + row);
      press(await until(() => Array.from(root.querySelectorAll('.dm-center dm-button')).find((b) => b.textContent.trim() === D.t('common.import')), 'Importera'));
      const lay = await until(() => root.querySelector('[data-epd-open]'), 'the way to a model'); const ds = (await datasets.list('all')).find((d) => !before.has(d.id)); made.push(ds.id); t.deepEqual([ds.source.format, ds.source.epd.unit.id], ['epd', 'm2']);
      press(lay); const dlg = /** @type {any} */ (await until(() => document.querySelector('dialog[open] [data-epd-lay-dialog]'), 'the dialog')); const pick = async (name, v) => { const el = await until(() => dlg.querySelector(`[data-epd-lay="${name}"]`), name); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); return el; };
      if (!dlg.querySelector('[data-epd-lay="on"]')) await pick('model', model.id); const on = await until(() => dlg.querySelector('[data-epd-lay="on"]'), 'the types', 40000); await pick('on', on.options.find((o) => o.label.startsWith('Skivvägg')).value);
      t.equal(dlg.querySelector('[data-epd-lay="indicator"]').value, 'GWP-fossil', 'what the Swedish declaration counts'); t.equal(dlg.querySelector('[data-epd-counts]').getAttribute('data-epd-counts'), 'review'); const tick = dlg.querySelector('[data-epd-lay="reviewed"]'); const words = tick.closest('label'); words.style.width = '200px'; t.ok(words.lastElementChild.scrollWidth <= words.lastElementChild.clientWidth + 1 && words.lastElementChild.clientHeight > 20, 'the choice says all its words, over several lines'); words.style.width = ''; tick.checked = true; tick.dispatchEvent(new Event('change')); t.equal(dlg.querySelector('[data-epd-counts]').getAttribute('data-epd-counts'), 'ok');
      t.ok(dlg.querySelector('[data-epd-say="expired"]') && dlg.querySelector('[data-epd-say="later"]')); t.ok(!/epd\.[a-z]+\./.test(dlg.textContent), dlg.textContent);
      press(Array.from(document.querySelectorAll('dialog[open] .dm-dialog-actions dm-button')).find((b) => b.textContent.trim() === D.t('epd.lay.make')));
      await until(() => root.querySelector('.dm-right [data-ai-changes]') && /Pset_EnvironmentalImpactIndicators|PÅ-0001/.test(root.querySelector('.dm-right').textContent), 'the steps in Ändringar', 60000);
      const e = Object.entries(await D.require('analysis/climate-declaration').epds()).find(([k]) => k === 'e:PÅ-0001|m2|14'); t.deepEqual(e && e[1], { indicator: 'GWP-fossil', reviewed: true, waste: false });
    } finally { for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); root.remove(); for (const k of KEYS) { if (kept[k] === null) await idb.deleteSetting(k); else await idb.setSetting(k, kept[k]); } for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 150000);

  test('epd: Python writes the sets, the climate tools read them back, and another declaration replaces them', async (t) => {
    await load(); await D.ensure(['ai'], () => true); if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const fit = D.require('analysis/epd-fit'); const f = F(); const datasets = D.require('data/datasets'); const tools = D.require('ai/write-tools'); const declaration = D.require('analysis/climate-declaration'); const life = D.require('analysis/climate-life'); const made = /** @type {string[]} */ ([]);
    const idb = D.require('platform/storage/idb'); const KEYS = ['klimat:epd', 'klimat:livscykel:material']; const kept = {}; for (const k of KEYS) kept[k] = await idb.getSetting(k, null);
    const lay = async (from, epd, indicator) => { const model = await fit.read(from); const type = model.types[0]; const fitted = fit.fit(epd, type.ids.map((e) => model.held.get(e)), {}); const out = fit.stepsOf(epd, model, type, fitted, { indicator, whole: true, about: 'Om' }); const cs = tools.create(from);
      for (const x of out.steps) { const r = tools.call(cs, x.tool, x.args); t.ok(r.ok, x.tool + ': ' + JSON.stringify(r)); }
      const res = await D.require('data/ifc-ops').previewChangeset(from, tools.toWheel(cs)); t.equal(res.report.errors, 0, JSON.stringify(res.report.findings)); const ds = await D.require('io/import').run(new File([res.bytes], 'ut.ifc'), { format: 'model' }, null, 'Ut'); made.push(ds.id); await fit.keep(ds.id, epd, type, fitted, { indicator, as: 'GWP-fossil', reviewed: true }, out.perUnit); return { id: ds.id, text: new TextDecoder().decode(res.bytes) }; };
    try {
      await D.require('data/python-bridge').bridge.start(); const first = await D.require('io/import').run(house().file, { format: 'model' }, null, 'EPD-hus'); made.push(first.id);
      const one = await lay(first.id, await read(f.xml(), f.flow()), 'GWP-fossil'); const epds = await declaration.modelEpds(one.id); t.deepEqual(Array.from(epds.values()).map((e) => [e.source, e.unitId, e.perUnit, e.phase, e.fromType, e.total]).sort((a, b) => a[5] - b[5]), [['PÅ-0001', 'm2', 14, 'PRODUCTION', true, 84], ['PÅ-0001', 'm2', 14, 'PRODUCTION', true, 168]]);
      const later = Array.from((await life.modelOf(one.id)).values())[0]; t.deepEqual(later.map((e) => [e.module, e.perUnit, e.said.indicator]), [['c3', 2, 'GWP-fossil']], 'the later stage out of the file');
      const data = await D.require('analysis/climate').gather(one.id); const specific = await declaration.specificFor(one.id, data.posts); const post = data.posts.find((p) => p.area === 12 && epds.has(p.id)); const got = specific(post, null, null); t.deepEqual([got.reason, got.a1a3, got.epd.number], ['', 168, 'PÅ-0001'], 'counted, and it says by which declaration');
      // The core measures the elements again when the steps are applied: the quantities are the same as before.
      const again = await fit.read(one.id); t.deepEqual(again.types[0].ids.map((e) => again.held.get(e).m2).sort((a, b) => a - b), [6, 12]);
      const two = await lay(one.id, await read(f.xml({ number: 'PÅ-0002', values: { fossil: { 'A1-A3': 3 } } }), f.flow()), 'GWP-fossil'); const now = Array.from((await declaration.modelEpds(two.id)).values()); t.deepEqual(now.map((e) => [e.source, e.perUnit]), [['PÅ-0002', 3], ['PÅ-0002', 3]]); t.deepEqual(now.map((e) => e.total).sort((a, b) => a - b), [18, 36]);
      t.deepEqual([(two.text.match(/'Pset_EnvironmentalImpactIndicators'/g) || []).length, (two.text.match(/=\s*IFCDOCUMENTREFERENCE\(/g) || []).length, /PENRT|TotalPrimaryEnergyConsumption/.test(two.text)], [1, 1, false], 'nothing of the first is left'); t.equal((await life.modelOf(two.id)).size, 0, 'and no later stage of it');
    } finally { for (const k of KEYS) { if (kept[k] === null) await idb.deleteSetting(k); else await idb.setSetting(k, kept[k]); } for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 600000);
})();
