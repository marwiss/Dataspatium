// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A plan's facts (ui/bearbeta/plan-facts, data/plan-edit setFacts): the statuses of the national specification and of Boverket's ÖP
 * catalogue, a change as one step that is undone and done again, the check of the genomförandetid, the plan description begun
 * (docgen/plan-description), and the map that comes close to something small (viz/ol-map).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const made = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  /** A closed square around Örebro, `side` degrees wide. */
  const square = (w, s, side) => JSON.stringify({ type: 'Polygon', coordinates: [[[w, s], [w + side, s], [w + side, s + side], [w, s + side], [w, s]]] });
  const dp = async (rows) => { const meta = await D.ensure(['recipes'], () => D.require('data/plan-new')).then((n) => n.createDetailed({ name: 'Uppgifterna', syfte: 'Bostäder' }, rows)); made.push(meta.id); return meta.id; };
  const facts = async (id) => (await datasets.get(id)).plan;

  test('plan facts: a change is one step of the log, undone and done again, and only words about the plan', async (assert) => {
    const id = await dp([]);
    const edit = D.require('data/plan-edit');
    const before = await facts(id);
    await edit.setFacts(id, { status: 'samråd', genomforandetid: '60', syfte: 'Bostäder\r\n\r\noch en gata' });
    let now = await facts(id);
    assert.deepEqual([now.status, now.genomforandetid, now.syfte, now.objektid], ['samråd', '60', 'Bostäder\noch en gata', before.objektid]);
    await edit.undo(id);
    now = await facts(id);
    assert.deepEqual([now.status, 'genomforandetid' in now, now.syfte], ['påbörjad', false, 'Bostäder'], 'as it was, without the fact it lacked');
    await edit.redo(id);
    assert.equal((await facts(id)).genomforandetid, '60', 'done again');
    let refused = '';
    try { await edit.setFacts(id, { objektid: 'x' }); } catch (err) { refused = String(err.message); }
    assert.ok(refused, 'the identity is not to be changed');
    return 'ok';
  }, 30000);

  test('plan facts: the dialog offers the specification\'s statuses, keeps a word of the plan\'s own and opens the folded field that is wrong', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const id = await dp([]);
    const planFacts = await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/plan-facts'));
    const seen = {};
    const ui = { dialog: { open: async (o) => {
      const get = (key) => /** @type {any} */ (o.body.querySelector(`[data-plan-fact="${key}"]`));
      document.body.appendChild(o.body);
      seen.values = get('status').options.map((x) => x.value); seen.status = get('status').value;
      get('datumAntagande').value = '2026-02-30';
      seen.refused = o.actions[1].check(); seen.open = o.body.querySelector('[data-plan-facts-more]').open;
      get('datumAntagande').value = '2026-02-28';
      seen.taken = o.actions[1].check();
      o.body.remove();
      return true;
    } } };
    const info = Object.assign({}, await facts(id), { status: 'vilande' });
    assert.equal(await planFacts.open(ui, { id, slag: 'detaljplan', info }), true);
    assert.deepEqual(seen.values, ['', 'vilande'].concat(planFacts.STATUSES));
    assert.deepEqual([seen.status, seen.refused, seen.open, seen.taken], ['vilande', false, true, true]);
    assert.deepEqual([(await facts(id)).datumAntagande, (await facts(id)).status], ['2026-02-28', 'påbörjad'], 'only what was changed is written');
    const status = async (then) => { await planFacts.open({ dialog: { open: async (o) => {
      const get = (key) => /** @type {any} */ (o.body.querySelector(`[data-plan-fact="${key}"]`));
      document.body.appendChild(o.body);
      try { return await then((word) => { get('status').value = word; get('status').dispatchEvent(new CustomEvent('change')); }, get('datumStatusforandring'), o.actions[1].check); } finally { o.body.remove(); }
    } } }, { id, slag: 'detaljplan', info: await facts(id) }); return facts(id); };
    let now = await status((choose, date, check) => { choose('samråd'); seen.asked = check(); date.value = '2026-03-02'; return check(); });
    assert.deepEqual([seen.asked, now.status, now.datumStatusforandring], [false, 'samråd', '2026-03-02'], 'a new status asks for its day');
    now = await status((choose, date, check) => { choose('granskning'); seen.emptied = date.value; seen.asked = check(); choose('samråd'); seen.back = date.value; return check(); });
    assert.deepEqual([seen.emptied, seen.asked, seen.back, now.status], ['', false, '2026-03-02', 'samråd'], 'the old day does not follow to the new status');
    const events = await D.require('data/op-catalog').valuesOf('Planhändelse', '2026-01-01');
    assert.ok(events.length === 7 && events.includes('Antagen') && events.includes('Klar för granskning'), events.join(', '));
    assert.equal((await D.require('data/op-catalog').valuesOf('Planhändelse', '2020-01-01')).length, 7, 'a plan older than the group gets the newest');
    return 'ok';
  }, 30000);

  test('plan facts G674: the facts that a step lacks are unfolded, and the first of them has the focus', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const meta = await D.ensure(['recipes'], () => D.require('data/plan-new')).then((n) => n.create({ name: 'ÖP 1992', kommunkod: '1880', boundary: false })); made.push(meta.id); const planFacts = await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/plan-facts'));
    const seen = async (/** @type {string[]|undefined} */ missing) => { let got = /** @type {any} */ (null); await planFacts.open(Object.assign({ button: D.require('ui/basic').button }, D.require('ui/overlays'), { dialog: { open: async (/** @type {any} */ o) => { document.body.appendChild(o.body); try { await wait(30); const at = document.activeElement; got = [o.body.querySelector('[data-plan-facts-more]').open, o.body.querySelector('[data-plan-facts-underlag]').open, ['[data-plan-fact="digitaltUrsprung"]', '[data-plan-underlag-add]'].findIndex((s) => { const el = o.body.querySelector(s); return !!el && el.contains(at); })]; } finally { o.body.remove(); } return false; } } }), { id: meta.id, slag: 'oversiktsplan', info: await facts(meta.id), missing }); return got; };
    assert.deepEqual([await seen(['digitaltUrsprung', 'underlag']), await seen(['underlag']), await seen(undefined)], [[true, true, 0], [false, true, 1], [false, false, -1]]); return 'ok';
  }, 30000);

  test('plan notes: written without a wait, they are in the file when the plan is closed after its saves', async (assert) => {
    const id = await dp([{ objektid: 'aaaaaaaa-0000-4000-8000-000000000009', objekttyp: 'planomrade' }]);
    for (let i = 1; i <= 3; i++) {
      const written = datasets.updateMeta(id, { planWork: { steps: { sheet: true }, n: i } }, { quiet: true }); written.catch(() => {});
      await datasets.flushSaves(); datasets.close(id); assert.equal((await datasets.ensureOpen(id)).meta.planWork.n, i);
    }
    return 'ok';
  });

  test('plan view: the plan saved while a shape is drawn is drawn again when the shape is let go, not under it', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const id = await dp([{ objektid: 'aaaaaaaa-0000-4000-8000-000000000001', objekttyp: 'planomrade', geometri: JSON.stringify({ type: 'Polygon', coordinates: [[[15.2, 59.27], [15.204, 59.27], [15.204, 59.272], [15.2, 59.272], [15.2, 59.27]]] }) }]);
    await D.ensure(['bearbeta', 'maps', 'plan']);
    const olh = D.require('tests/ol-helpers');
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; top:0; width:1400px; height:900px;';
    const host = document.createElement('div'); host.style.cssText = 'position:absolute; left:-10000px; top:0; width:1000px; height:800px; display:flex;';
    const center = document.createElement('div'); center.style.cssText = 'width:680px; height:700px; display:flex; flex-direction:column;';
    const right = document.createElement('div'); right.style.cssText = 'width:320px;';
    host.append(center, right); document.body.append(root, host);
    const until = async (fn, label) => { for (let i = 0; i < 250; i++) { if (await fn()) return; await wait(40); } throw new Error('timeout waiting for ' + label); };
    const consent = D.require('platform/consent'); consent.setAsker(async () => ({ allow: false, remember: false }));
    let view = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      view = D.require('ui/bearbeta/plan-view').create(shell.ctx, { onTable() {}, tileFactory: () => ({}) });
      const where = { center, right };
      await view.render(await datasets.get(id), where);
      const drawnMap = () => view.handle && center.querySelector('.dm-plan-view[data-plan-layers-drawn]');
      await until(drawnMap, 'the map');
      await until(() => center.querySelector('[data-plan-edit="start"] button'), 'Redigera planen');
      center.querySelector('[data-plan-edit="start"] button').click();
      await until(() => host.querySelector('[data-plan-edit-bar]') && drawnMap(), 'editing');
      await olh.tool(center, 'drawArea');
      await until(() => view.editor.drawing, 'the drawing');
      const map = view.handle;
      const saved = Object.assign({}, await datasets.get(id), { updatedAt: '2099-01-01T00:00:00.000Z' });
      await view.render(saved, where);
      assert.ok(view.handle === map && view.editor.drawing && center.querySelector('[data-plan-drawing="polygon"]'), 'the drawing goes on');
      assert.ok(view.editor.escape(), 'let go');
      await until(() => view.handle && view.handle !== map && drawnMap(), 'the plan drawn again');
      assert.ok(!view.editor.drawing);
      // A plan that has changed is read anew; the record alone saved again leaves the map as it is.
      // Two renders on each other's heels, the first one's rows read last: the map and the rows are of the same reading.
      const vizData = D.require('viz/data'); const real = vizData.fetchRows; let reads = 0;
      vizData.fetchRows = async (...a) => { const n = reads++; const got = await real(...a); if (!n) await wait(400); return got; };
      try {
        const at = async (day) => Object.assign({}, await datasets.get(id), { updatedAt: `2099-01-${day}T00:00:00.000Z`, name: 'Plan ' + day });
        const [one, two] = [await at('02'), await at('03')];
        await Promise.all([view.render(one, where), view.render(two, where)]);
        await wait(500);
      } finally { vizData.fetchRows = real; }
      assert.ok(reads === 2 && view.state.rows.length === 1 && view.handle.featureByRow.has(view.state.rows[0]), 'the map knows the rows');
    } finally { if (view) view.destroy(); consent.setAsker(null); root.remove(); host.remove(); }
    return 'ok';
  }, 60000);

  test('plan checks: a genomförandetid that is missing, too short or in order, and none asked of an older kind of plan', async (assert) => {
    const kc = await D.ensure(['kontrollera'], () => D.require('data/kind-checks'));
    const key = async (plan, rows = []) => { const f = (await kc.detailedPlan(rows, { plan })).flatMap((s) => s.findings).find((x) => /plan\.time\./.test(x.key)); return f ? f.key.split('.').pop() + ':' + f.status : ''; };
    assert.deepEqual([await key({}), await key({ genomforandetid: '24' }), await key({ genomforandetid: '60' }), await key({ typ: 'stadsplan' }), await key({ land: 'NO' })], ['missing:warn', 'range:warn', 'ok:ok', '', '']);
    assert.equal(await key({}, [{ objektid: 'a', objekttyp: 'administrativ', kategori: 'Genomförandetid', formulering: 'Genomförandetiden är 5 år' }]), '', 'given as a provision');
    return 'ok';
  }, 30000);

  test('plan export: the three Word files of a detailed plan have a name each (K31)', async (assert) => {
    const io = D.require('io/export'); const names = io.FORMATS.filter((f) => f.kind === 'plan' && f.ext === 'docx').map((f) => io.nameOf(f, 'Kvarnen'));
    assert.deepEqual(names, ['plan-provisions', 'plan-description', 'plan-interpretation'].map((id) => 'Kvarnen ' + D.t('export.named.' + id))); assert.equal(new Set(names).size, names.length);
    assert.equal(io.nameOf({}, 'Kvarnen'), 'Kvarnen'); return 'ok';
  });

  test('plan description: every theme of BFS 2020:8, filled with what the plan holds and nothing made up', async (assert) => {
    const themes = await D.ensure(['plan'], () => D.require('data/plan-themes')).then((x) => x.load());
    const doc = await D.ensure(['export'], () => D.require('docgen/plan-description'));
    const known = new Set(themes.flatMap((x) => x.grupper.map((g) => x.namn + '|' + g.namn)));
    assert.deepEqual(doc.ASKED.filter((a) => !known.has(a.tema + '|' + a.grupp)).map((a) => a.grupp), [], 'only groups of the annex');
    const empty = doc.toMarkdown({}, [], themes);
    for (const x of themes) assert.ok(empty.text.includes('## ' + x.namn), x.namn);
    assert.ok(!/### Allmän plats|33 a §/.test(empty.text) && /minst fem och högst femton år/.test(empty.text), 'nothing the plan does not bring about, and the period asked for');
    const full = doc.toMarkdown({ namn: 'Resan', syfte: 'Bostäder', genomforandetid: '60' }, [
      { objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', etikett: 'Behovet | nära stationen', geometri: square(15.2, 59.2, 0.001) },
      { objekttyp: 'anvandning', beteckning: 'GATA', formulering: 'Gata', geometri: square(15.201, 59.2, 0.001) },
    ], themes);
    const line = (start) => full.text.split('\n').find((l) => l.startsWith(start)) || '';
    assert.ok(/Behovet \\\| nära stationen \|$/.test(line('| B |')), 'the motive as text: ' + line('| B |'));
    assert.ok(line('| GATA |').includes(doc.TODO), 'a motive that is missing is said');
    assert.ok(/### Allmän plats/.test(full.text) && /33 a §/.test(full.text) && !/högst femton år/.test(full.text), 'the street, the homes and the period');
    assert.ok(full.left > 20 && full.left > 0, 'what is left is counted: ' + full.left);
    return 'ok';
  }, 30000);

  test('plan description: the Word file is read back as Planbeskrivning 2.0, the motives tied to their provisions and the rest to the plan', async (assert) => {
    if (typeof DOMParser === 'undefined') return 'ok';
    const doc = await D.ensure(['export'], () => D.require('docgen/plan-description'));
    const objektid = '7a1b2c3d-aaaa-4bbb-8ccc-ddddeeeeffff'; const ids = [1, 2, 3].map((n) => `b9f0e1d2-0000-4000-8000-00000000000${n}`);
    const made2 = await doc.toDocx({ objektid, namn: 'Resan', syfte: 'Bostäder & en gata', genomforandetid: '60' }, [
      { objektid: ids[0], objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', etikett: 'Behovet nära stationen', geometri: square(15.2, 59.2, 0.001) },
      { objektid: ids[1], objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', etikett: 'Behovet nära stationen', geometri: square(15.202, 59.2, 0.001) },
      { objektid: ids[2], objekttyp: 'anvandning', beteckning: 'GATA', formulering: 'Gata', geometri: square(15.201, 59.2, 0.001) },
    ], 'Resan');
    const file = new File([made2.blob], 'planbeskrivning.docx', { type: made2.blob.type });
    const reader = await D.ensure(['import'], () => D.require('io/importers/planbeskrivning'));
    assert.ok(await reader.sniff(file), 'a planbeskrivning, not only a document');
    const got = await reader.read(file);
    assert.equal(got.ref, objektid);
    const syfte = got.rows.find((r) => r.tema === 'Detaljplanens syfte');
    assert.ok(syfte && /Bostäder & en gata/.test(syfte.text) && syfte.rubrik === 'Detaljplanens syfte' && syfte.beskrivning_boverket, JSON.stringify(syfte));
    assert.deepEqual(got.rows.filter((r) => r.planbestammelsereferens).map((r) => [r.omfattning, r.planbestammelsereferens]), [['Motiv_B', ids[0]], ['Motiv_B', ids[1]], ['Motiv_GATA', ids[2]]]);
    assert.equal(got.rows.find((r) => r.omfattning === 'Motiv_B').text, 'Behovet nära stationen');
    assert.deepEqual(got.rows.filter((r) => !r.text || !r.grupp).map((r) => r.omfattning), [], 'every extent has its text and group');
    assert.equal(new Set(got.rows.map((r) => r.omfattning)).size, got.rows.length - 1, 'each name once');
    assert.ok(got.rows.every((r) => /^[A-Za-zÅÄÖåäö][A-Za-zÅÄÖåäö0-9_]{0,39}$/.test(r.omfattning)), 'names the specification takes');
    assert.ok(!got.rows.some((r) => /Tas med när/.test(r.text)), 'the groups only named belong to no extent');
    assert.ok(!(await reader.sniff(new File([(await doc.toDocx({ syfte: 'Utan identitet' }, [], 'Utan')).blob], 'utan.docx'))), 'a plan without an identity has nothing to refer to');
    return 'ok';
  }, 60000);

  test('map: something small fills the map, a lone point keeps its surroundings', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const olMap = await D.ensure(['maps'], () => D.require('viz/ol-map'));
    const leaflet = D.require('viz/leaflet'); const charts = D.require('viz/charts');
    await D.require('viz/ol').ensure();
    const zoomOf = async (name, geometry) => {
      const meta = await D.require('data/dataset-files').createDataset({ name, columns: [{ name: 'namn', type: 'text' }, { name: 'geometry', type: 'text' }], rows: [['a', geometry]], source: { kind: 'new' } });
      made.push(meta.id);
      const cols = await datasets.columns(meta.id);
      const chart = charts.create('map', meta, name); chart.map = leaflet.defaultMap(cols, meta);
      const el = document.createElement('div'); el.style.cssText = 'position:absolute; left:-9000px; top:0; width:600px; height:400px;'; document.body.appendChild(el);
      try { const hd = await olMap.create(el, chart, {}); await hd.ready; for (let i = 0; i < 50 && !el.querySelector('canvas'); i++) await wait(40); return hd.view().zoom; } finally { el.remove(); }
    };
    const plot = await zoomOf('Tomten', square(15.2, 59.2, 0.0005));
    assert.ok(plot > 16 && plot <= 19, 'a plot some thirty metres wide: zoom ' + plot);
    assert.ok((await zoomOf('Punkten', JSON.stringify({ type: 'Point', coordinates: [15.2, 59.2] }))) <= 14, 'the point');
    return 'ok';
  }, 30000);

  test('plan facts: tidy', async () => { for (const id of made) { try { await datasets.remove(id); } catch (_e) { /* gone */ } } return 'ok'; });
})();
