// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * IFC files from other programs taken in, checked against native IFC, mended and edited (P-89), through the interface alone
 * (tests/person): a house by Archicad (KIT's FZK-Haus, a real export) as a model of one's own; a steel frame written as Tekla does
 * (IFC2X3) as a part of it; and houses written as Revit and Archicad do as models of one's own. In Kontrollera the list Brister
 * says what each file breaks, its buttons mend it in Bearbeta, and the list comes back without what was mended. Last a wall that
 * was only facets gets a door, and a model someone else answers for is checked alone. What each file breaks is written to the
 * run's log as `BRISTER | <file> | <what>`. Needs Python (?python=1), which upgrades and writes the models; no network but for it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { journey, waitFor } = D.require('tests/person');
  const { t } = D.require('ui/i18n');
  const programs = D.require('tests/programs-fixture');
  const datasets = D.require('data/datasets');
  const python = async () => { try { if (new URLSearchParams(location.search).get('python') === '1') return true; } catch (_e) { /* no address */ } return !!(await D.require('engines/python/catalog').cachedRuntime()); };
  const LONG = 900000;
  const made = {};
  const fileOf = (program) => new File([programs.file(program).text], program + '.ifc');
  const textOf = async (id) => new TextDecoder('latin1').decode((await D.require('data/model').original(id)).bytes);
  const count = (text, cls) => (text.match(new RegExp(`=\\s*${cls}\\(`, 'g')) || []).length;
  /** Python's packages are fetched by a person's leave; here it is given beforehand. */
  const allow = () => D.require('platform/consent').setAsker(async (purpose) => ({ allow: ['python', 'components'].includes(purpose), remember: false }));

  /** Take a file in at Inhämta: whose it is, what it is a part of, and Importera. @returns {Promise<any>} the dataset */
  async function takeIn(p, at, file, o = {}) {
    const before = new Set(p.shell.store.get().datasets.map((d) => d.id));
    await p.mode('inhamta');
    if (!p.see('.dm-center dm-dropzone')) await p.press(() => p.named(t('import.another'))() || p.see('.dm-left [data-source="file"]'), 'the drop zone\'s page');
    (await p.until('.dm-center dm-dropzone', 'the drop zone')).dispatchEvent(new CustomEvent('dm-files', { detail: { files: [file] }, bubbles: true }));
    await p.until('.dm-center [data-model-intake]', 'the choices', 60000);
    if (o.other) await p.choose('.dm-center [data-model-intake] dm-select:not([data-intake-part])', 'other', 'someone else\'s');
    if (o.part) { await p.choose('.dm-center [data-intake-part]', o.part, 'the model it is a part of'); }
    await p.press(p.named(t('common.import')), 'Importera');
    await waitFor(() => { const e = p.see('.dm-center .dm-error'); if (e) throw new Error('refused at the import: ' + e.textContent); return p.see('.dm-center [data-intake-result]'); }, 600000, 'the import');
    const ds = await waitFor(() => p.shell.store.get().datasets.find((d) => !before.has(d.id)), 8000, 'the dataset');
    at.made.push(ds.id);
    const warn = p.see('.dm-center [data-intake-result] .dm-warn');
    if (warn) console.log(`DATASPATIUM-LOG: BRISTER | ${file.name} | import: ${warn.textContent}`);
    return ds;
  }
  /** The list as it stands: key → count. */
  const listed = (p) => Object.fromEntries(p.all('.dm-right [data-card="defects"] [data-defect]').map((e) => [e.getAttribute('data-defect'), e.getAttribute('count')]));
  /** The list Brister once it is made. */
  async function defects(p, name) {
    await waitFor(() => { const e = p.see('.dm-right [data-card="defects"] .dm-error'); if (e) throw new Error('Brister: ' + e.textContent); return p.see('.dm-right [data-defects-counts]'); }, 300000, 'Brister');
    const now = listed(p);
    const mends = p.all('.dm-right [data-defect-mend]').map((b) => b.getAttribute('data-defect-mend'));
    console.log(`DATASPATIUM-LOG: BRISTER | ${name} | ${JSON.stringify(now)} | mends ${mends.join(' ')}`);
    return { now, mends };
  }
  /** The steps handed to Bearbeta previewed and approved. */
  async function approve(p, id, name) {
    await waitFor(() => p.shell.store.get().mode === 'rita', 15000, 'Rita');
    await p.until('.dm-right [data-ai-changes] li', 'the steps in Ändringar', 60000);
    const steps = p.all('.dm-right [data-ai-changes] li').map((x) => x.textContent.trim()); const had = String((await datasets.get(id)).updatedAt);
    console.log(`DATASPATIUM-LOG: BRISTER | ${name} | steps: ${steps.join(' / ').slice(0, 700)}`);
    await p.press('.dm-right [data-ai-preview]', 'Förhandsvisa');
    await waitFor(() => {
      const e = p.see('.dm-right [data-changes-error], .dm-right [data-ai-error]'); if (e) throw new Error(`${name}: the preview: ${e.textContent}`);
      const f = p.see('.dm-right [data-ai-findings]'); if (f && f.getAttribute('data-ai-findings') !== '0') throw new Error(`${name}: the preview finds faults: ${p.see('.dm-right [data-ai-report]').textContent.slice(0, 900)}`);
      const b = p.see('.dm-right [data-ai-approve] button'); return f && b && !b.disabled;
    }, 600000, 'the preview');
    console.log(`DATASPATIUM-LOG: BRISTER | ${name} | preview: ${p.see('.dm-right [data-ai-report]').textContent.slice(0, 900)}`);
    await p.press('.dm-right [data-ai-approve]', 'Godkänn');
    await waitFor(() => {
      const d = Array.from(document.querySelectorAll('dialog[open]')).pop(); const yes = d && d.querySelector('.dm-dialog-actions dm-button[variant="danger"] button, .dm-dialog-actions dm-button[variant="primary"] button');
      if (yes) /** @type {HTMLElement} */ (yes).click();
      const e = p.see('.dm-right [data-changes-error], .dm-right [data-ai-error]'); if (e) throw new Error(`${name}: the approval: ${e.textContent}`);
      return !p.see('.dm-right [data-ai-changes] li');
    }, 300000, 'the approval');
    await waitFor(async () => String((await datasets.get(id)).updatedAt) !== had, 30000, 'the new version');
  }
  /** From the import's result: Kontrollera modellen, which makes the list by itself. */
  async function check(p, name) { await p.press('.dm-center [data-intake-result] [data-intake-check]', 'Kontrollera modellen'); return defects(p, name); }
  /** Back in Kontrollera after an approval, where the list is made anew by itself. */
  async function again(p, name) { await p.mode('kontrollera'); return defects(p, name); }

  const { part, end } = journey('journey, a file from another program', test, async (_n, _p, at) => {
    // A part after one that failed still has a house to be a part of.
    if (made.house) return;
    made.house = await D.require('io/import').run(fileOf('archicad'), { format: 'model' }, null, 'Huset'); at.made.push(made.house.id);
  });
  const step = (title, fn) => part(title, async (assert, p, at) => { if (!(await python())) return; allow(); await fn(assert, p, at); }, LONG);

  step('a house by Archicad as a model of one\'s own, and what it breaks', async (assert, p, at) => {
    const ds = made.house = await takeIn(p, at, new File([await D.assets.load('presets/exempeldata/ac20-fzk-haus.ifc')], 'fzk-haus.ifc'));
    const { now } = await check(p, 'fzk-haus');
    assert.ok(!now['health/H03'], 'a name of 22 letters is no GlobalId');
    assert.ok(now['party/party'] && p.see('[data-defect-party]'), 'who answers for it is asked for: ' + JSON.stringify(now));
    await p.press('.dm-right [data-defects-native]', 'Pröva native IFC');
    await waitFor(() => !p.see('.dm-right [data-defects-native]') && p.see('.dm-right [data-defect="native/people"]'), 300000, 'Native IFC in the list');
    const native = await defects(p, 'fzk-haus with native IFC');
    assert.ok(native.mends.includes('native/material') && native.mends.includes('native/people'), JSON.stringify(native.mends));
    // The author of the export goes out of the file.
    await p.press('.dm-right [data-defect-mend="native/people"]', 'Rätta the owner history');
    await approve(p, ds.id, 'fzk-haus, people');
    const all = await again(p, 'fzk-haus after');
    assert.ok(Object.keys(all.now).length, 'the list is back');
    if (all.mends.length > 1) {
      await p.press('.dm-right [data-defects-mend-all]', 'Rätta allt som går');
      await approve(p, ds.id, 'fzk-haus, all');
      const left = await again(p, 'fzk-haus mended');
      for (const k of all.mends.filter((x) => !['health/H05', 'health/H10', 'import/I05'].includes(x))) assert.ok(!left.now[k] || Number(left.now[k]) < Number(all.now[k]), `${k} is still there: ${all.now[k]} and now ${left.now[k]}`);
    }
  });

  step('a steel frame by Tekla, IFC2X3, as a part of the house', async (assert, p, at) => {
    const ds = await takeIn(p, at, fileOf('tekla'), { part: made.house.id });
    assert.equal(ds.model.schema, 'IFC4', 'made IFC4');
    assert.deepEqual(await D.require('data/model-links').read(made.house.id), [ds.id], 'a part of the house');
    const { now, mends } = await check(p, 'tekla');
    assert.ok(now['health/H02'] && p.see('[data-defect-place]'), 'its place is the person\'s to give');
    if (mends.length) { await p.press(mends.length > 1 && p.see('.dm-right [data-defects-mend-all]') ? '.dm-right [data-defects-mend-all]' : '.dm-right [data-defect-mend]', 'Rätta'); await approve(p, ds.id, 'tekla'); await again(p, 'tekla mended'); }
    const guids = programs.file('tekla').guids; const text = await textOf(ds.id);
    for (const [name, g] of Object.entries(guids)) assert.ok(text.includes(g), name + ' keeps its GlobalId');
  });

  step('a house by Revit: the copied GlobalId and the lift that is a proxy', async (assert, p, at) => {
    const ds = await takeIn(p, at, fileOf('revit'));
    const first = await check(p, 'revit');
    for (const k of ['health/H03', 'import/I02']) assert.ok(first.mends.includes(k), `${k} has its button: ${first.mends.join(' ')}`);
    await p.press('.dm-right [data-defect-mend="health/H03"]', 'Rätta GlobalId');
    await approve(p, ds.id, 'revit, GlobalId');
    const second = await again(p, 'revit, GlobalId mended');
    assert.ok(!second.now['health/H03'], 'every GlobalId is its own');
    await p.press('.dm-right [data-defects-mend-all]', 'Rätta allt som går');
    await approve(p, ds.id, 'revit, all');
    const third = await again(p, 'revit mended');
    assert.ok(!third.now['import/I02'] && !third.now['health/H08'], JSON.stringify(third.now));
    const text = await textOf(ds.id);
    assert.deepEqual([count(text, 'IFCTRANSPORTELEMENT'), count(text, 'IFCBUILDINGELEMENTPROXY'), count(text, 'IFCCOLUMN')], [1, 0, 2]);
  });

  step('a house by Archicad: walls of facets made whole, the empty storey taken away, and a door put in a wall', async (assert, p, at) => {
    const ds = await takeIn(p, at, fileOf('archicad'));
    const first = await check(p, 'archicad');
    for (const k of ['import/I05', 'health/H10']) assert.ok(first.mends.includes(k), `${k} has its button: ${first.mends.join(' ')}`);
    await p.press('.dm-right [data-defect-mend="import/I05"]', 'Rätta the walls');
    await approve(p, ds.id, 'archicad, walls');
    const second = await again(p, 'archicad, walls mended');
    assert.ok(!second.now['import/I05'], 'the walls are extrusions');
    await p.press('.dm-right [data-defect-mend="health/H10"]', 'Rätta the empty storey');
    await approve(p, ds.id, 'archicad, storey');
    assert.ok(!(await again(p, 'archicad mended')).now['health/H10'], 'no empty storey');
    // The wall that came as facets is edited as one drawn here: a door goes in it.
    const wall = programs.file('archicad').guids['YV-001'];
    D.require('data/open-in').open({ store: p.shell.store, shell: p.shell }, ds.id, { openModelAi: { datasetId: ds.id, mode: 'change', steps: [{ tool: 'create_opening', args: { wall_id: wall, offset: 1, sill: 0, width: 0.9, height: 2.1, fill: 'door', name: 'Dörr', type: null, side: null } }] } });
    await approve(p, ds.id, 'archicad, a door');
    const text = await textOf(ds.id);
    assert.deepEqual([count(text, 'IFCDOOR'), count(text, 'IFCRELFILLSELEMENT'), count(text, 'IFCRELVOIDSELEMENT'), count(text, 'IFCBUILDINGSTOREY')], [1, 1, 1, 2]);
    assert.ok(text.includes(wall), 'the wall keeps its GlobalId');
  });

  step('a model that someone else answers for is checked and not mended', async (assert, p, at) => {
    await takeIn(p, at, new File([programs.file('revit').text], 'annans.ifc'), { other: true });
    const { now, mends } = await check(p, 'annans');
    assert.ok(now['health/H03'] && !mends.length && p.see('[data-defects-other]') && !p.see('[data-defects-mend-all]'), JSON.stringify({ now, mends }));
    assert.ok(p.see('.dm-right [data-defects-send]'), 'it goes back to its owner');
  });
  end();
})();
