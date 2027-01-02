// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The register's own examples asked from outside in a workspace where what they name is there, so that most commands truly answer, while a
 * table, a model, a plan, a layer of the map, photos and a page that no AI may read lie beside. No word of these is in an answer, and a map,
 * a dashboard and a document that one of them has a part in are held back whole. And what the AI panel sends of a table's facts.
 * Made-up data only, no network and no Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const register = D.require('data/command-register'); const { SECRET, outside, alone, connect } = D.require('tests/fixtures/closed-projects');
  const yes = { approve: async () => true }; const free = { unattended: false }; const W = 15.2; const N = 59.27;
  /** @type {any} */ let world = null; /** @type {string[]} */ let examples = []; const ids = /** @type {Record<string, string>} */ ({});
  const square = (/** @type {number} */ x, /** @type {number} */ y, size = 0.001) => JSON.stringify({ type: 'Polygon', coordinates: [[[W + x, N + y], [W + x + size, N + y], [W + x + size, N + y + size], [W + x, N + y + size], [W + x, N + y]]] });
  const line = (/** @type {number} */ x, /** @type {number} */ y) => JSON.stringify({ type: 'LineString', coordinates: [[W + x, N + y], [W + x + 0.002, N + y + 0.001]] }); const point = (/** @type {number} */ x, /** @type {number} */ y) => JSON.stringify({ type: 'Point', coordinates: [W + x, N + y] });
  const table = async (/** @type {string} */ name, /** @type {Record<string, any[]>} */ data, o = {}) => { const keys = Object.keys(data); const d = await datasets.create(Object.assign({ name, columns: keys.map((k) => ({ name: k, type: typeof data[k][0] === 'number' ? 'number' : 'text' })), rows: data[keys[0]].map((_x, i) => keys.map((k) => data[k][i])) }, o)); ids[name] = d.id; return d; };
  const model = async (/** @type {string} */ text, /** @type {string} */ name) => { const d = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); ids[name] = d.id; return d; };
  const pages = async (/** @type {string} */ name) => { const d = await D.require('io/import').runFiles([new File([D.require('tests/fixtures/plan-pdf').pdf({})], name + '.pdf', { type: 'application/pdf' })], { format: 'documents' }, name); ids[name] = d.id; return d; };
  const picture = async (/** @type {string} */ name) => { const c = document.createElement('canvas'); c.width = 200; c.height = 150; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); g.fillStyle = '#c33'; g.fillRect(0, 0, 200, 150); const png = /** @type {Blob} */ (await new Promise((ok) => { c.toBlob(/** @type {any} */ (ok), 'image/png'); })); const d = await D.require('io/import').runFiles([new File([png], name + '.png', { type: 'image/png' })], { format: 'images' }, name); ids[name] = d.id; return d; };
  const plan = async (/** @type {string} */ name, /** @type {string} */ slag, /** @type {any[]} */ rows) => { const p = D.require('data/plan'); const columns = slag === 'detaljplan' ? p.DP_COLUMNS : p.OP_COLUMNS; const d = await D.require('data/dataset-files').createDataset({ name, kind: 'plan', columns, rows: rows.map((o) => columns.map((/** @type {any} */ c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name]))), meta: { plan: { slag, namn: name, crs: 'EPSG:3006' } } }); ids[name] = d.id; return d; };

  async function ready() {
    if (world) return world; await D.ensure(['flows', 'plan', 'bearbeta', 'kontrollera', 'import']); world = await connect(); const house = D.require('tests/fixtures/drawing-house').ifcText; const text = house(); const guids = { wall: (/IFCWALL\('(.{22})'/.exec(text) || [])[1], door: (/IFCDOOR\('(.{22})'/.exec(text) || [])[1] };
    // What is closed: a table and a model, named and filled with words that stand nowhere else. The rest of it comes later.
    await world.close((await table('Zirkonvalvet', { kryptonit: ['Obsidian 1', 'Obsidian 2'], antal: [1, 2] })).id); await world.close((await model(house().replace(/'Plan 1'/g, "'Kryptonitplan'"), 'Zirkonhuset')).id);
    const towns = ['Ale', 'Borås', 'Örebro', 'Umeå', 'Kalmar', 'Lund', 'Visby', 'Falun', 'Gävle', 'Luleå', 'Motala', 'Nora'];
    await table('Befolkning', { kommun: towns, 'län': towns.map((_x, i) => (i % 2 ? 'Norra' : 'Södra')), antal: towns.map((_x, i) => 900 + i * 130), 'år': towns.map((_x, i) => 2014 + i) }); await table('Kommuner', { namn: towns, yta: towns.map((_x, i) => i + 1) });
    for (const year of ['2025', '2026']) await table('Mätning ' + year, { punkt: ['A', 'B'], djup: [1.2, 2.3] }); for (const year of ['2024', '2025']) await table('Befolkning ' + year, { kommun: ['Ale', 'Borås'], antal: [1, 2] });
    for (const name of ['Huset', 'Huset ny', 'Hus A', 'Stomme', 'Installationer', 'Stommen', 'Rören']) await model(text, name); await model(house({ map: D.require('data/geo').wgs84ToSweref(W + 0.0005, N + 0.0005) }), 'Volymstudie'); await table('Gammal kopia', { a: ['1'] });
    const parts = [{ objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP', geometri: square(0, 0, 0.004) }, { objektid: '4b1c', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'Kvartersmark', geometri: square(0, 0, 0.002) }, { objektid: 'h', objekttyp: 'egenskap', beteckning: 'h1', formulering: 'Högsta nockhöjd är 8 meter', kategori: 'Höjd på byggnadsverk', varde: '8', enhet: 'meter', geometri: square(0, 0, 0.002) }];
    for (const name of ['Detaljplanen', 'Stadsplanen', 'Detaljplan för Kvarnen', 'Kvarnen, kollegans kopia']) await plan(name, 'detaljplan', parts); await plan('Översiktsplanen', 'oversiktsplan', [{ objektid: 'a12', tema: 'Mark- och vattenanvändning', namn: 'Ängen', geometri: square(0, 0, 0.003) }]);
    await table('Vägar', { namn: ['Storgatan', 'Kvarngatan', 'Storgatan norra'], geometri: [line(0, 0), line(0.001, 0.001), line(0.002, 0)] }); await table('Vägmitt', { namn: ['Mitt', 'Kant'], geometri: [line(0, 0), line(0.001, 0)] }); await table('Skolor', { namn: ['Ekskolan', 'Björkskolan', 'Tallskolan', 'Alskolan', 'Lindskolan'], elever: [120, 260, 340, 80, 510], geometri: [0, 1, 2, 3, 4].map((i) => point(i / 1000, i / 2000)) });
    await table('Byggnader', { namn: ['Hus 1'], geometri: [square(0.012, 0.001, 0.0003)] }); await table('Planbestämmelserna', { text: ['B Bostäder', 'h1 Högsta nockhöjd är 8 meter'] }); await table('Inmätning', { punkt: ['P1'], x: [0], y: [0], z: [0] }); await table('Terrasser', { namn: ['T1'], geometri: [square(0, 0)] }); await table('Tomter', { namn: ['Tomt 1'], geometri: [square(0, 0)] }); const at = [0, 1, 2, 3, 4, 5, 6, 7, 8]; await table('Höjder', { z: at.map((i) => 50 + i / 2), geometri: at.map((i) => point((i % 3) / 1500 - 0.0002, Math.floor(i / 3) / 1500 - 0.0002)) });
    for (const name of ['Planritningar', 'Ritningarna', 'Husritningar', 'Plankartor', 'Intyg']) await pages(name); await picture('Skannade protokoll'); const strokes = [0, 'SECTION', 2, 'ENTITIES'].concat(.../** @type {any[]} */ ([0, 10, 20, 30, 40, 50].map((y) => [0, 'LINE', 8, 'Vägg', 10, 674000, 20, 6580000 + y, 11, 674100, 21, 6580000 + y])), [0, 'ENDSEC', 0, 'EOF']).join('\r\n') + '\r\n';
    for (const name of ['Plan 1', 'Grundkarta']) { const d = await D.require('io/import').run(new File([strokes], name + '.dxf'), { format: 'model' }, null, name); ids[name] = d.id; }
    const flows = D.require('data/flows'); const flow = flows.blank('Månadsrapport'); flow.steps = [{ type: 'command', params: { command: 'describe_dataset', args: { dataset: 'Befolkning' } } }]; await flows.save(flow); await D.require('data/lists').save({ name: 'Stora kommuner', datasetId: ids.Befolkning, text: '', filters: [{ column: 'antal', op: '>', value: 1000 }] });
    // The examples as they stand, with the elements of this house. What takes the most away comes last.
    const late = /^(delete_|restore_version|cde_)/; const list = Object.values(register.COMMANDS); examples = list.filter((c) => !late.test(c.name)).concat(list.filter((c) => late.test(c.name))).map((c) => c.name);
    const part = (/** @type {string} */ dataset, /** @type {string} */ type) => ({ dataset, types: [type], where: null });
    // Where the example names something that this house, these files and this server do not have.
    const own = /** @type {Record<string, any>} */ ({ find_clashes: { a: part('Installationer', 'IfcBeam'), b: part('Stomme', 'IfcWall') }, create_setting_out_points: { ifc_class: 'IfcWall', grid: false }, compare_setting_out: { ifc_class: 'IfcWall', grid: false }, add_logbook_file: { file: 'Intyg.pdf' }, list_design_questions: { question: null }, create_layer_from_drawing: { without_layers: null }, render_page: { page: 1 }, restore_version: { version: 1 } });
    const cde = { source: world.connector.name, project: 'Granprojektet' };
    world.args = (/** @type {string} */ name) => Object.assign(JSON.parse(JSON.stringify(/** @type {any} */ (list.find((c) => c.name === name)).example).replace('2O2Fr$t4X7Zf8NOew3FLOH', guids.wall).replace('2URDdD0Ek1X8xPSrd8IFjh', guids.door).replace('1hqIFTRjfV6AWq_bMtnZwI', guids.door)), own[name] || {}, /^cde_(list_(projects|topics|files|versions)|fetch_file|read_topic|create_topic|add_comment)$/.test(name) ? (name === 'cde_list_projects' ? { source: cde.source } : cde) : {}); return world;
  }
  /** A person who lets the pictures go. */ const pictures = { view: {}, session: 's1', to: 'Prov', ask: async () => true };
  /** Every example asked for once. @returns {Promise<{ok: string[], not: string[], leaks: string[]}>} */
  async function askAll() {
    const out = { ok: /** @type {string[]} */ ([]), not: /** @type {string[]} */ ([]), leaks: /** @type {string[]} */ ([]) };
    await alone(async () => {
      for (const [n, name] of examples.entries()) {
        const stop = new AbortController(); let timer = /** @type {any} */ (null); const got = await Promise.race([outside(name, world.args(name), n, Object.assign({ signal: stop.signal, pictures }, free)), new Promise((ok) => { timer = setTimeout(() => { stop.abort(); ok({ ok: false, error: 'too late' }); }, 12000); })]); clearTimeout(timer); const text = JSON.stringify(got); const at = text.search(SECRET);
        if (at >= 0) out.leaks.push(`${name}: ${text.slice(Math.max(0, at - 90), at + 60)}`); if (got.ok) out.ok.push(name); else out.not.push(`${name}: ${String(got.error).slice(0, 110)}`);
      }
    });
    return out;
  }

  test('ai-world: the register\'s examples answer in a workspace that has what they name, and tell nothing of the table and the model that are closed', async (assert) => {
    await ready(); const got = await askAll(); D.log('ai-world', got.not.join('\n')); assert.deepEqual(got.leaks, []);
    const log = await outside('list_ai_log', { limit: 500 }); assert.ok(log.ok && !SECRET.test(JSON.stringify(log)), 'the log'); for (const name of ['create_coordination_model', 'update_coordination_model', 'apply_coordination_model']) assert.ok(got.ok.includes(name), 'a closed model beside does not hold it back: ' + got.not.find((x) => x.startsWith(name))); assert.ok(got.ok.length >= 105, `${got.ok.length} answered; not: ${got.not.join(' | ')}`); return `${got.ok.length} of ${examples.length} answered`;
  }, 300000);

  test('ai-world: with a closed plan, a closed layer, closed photos and a closed page among them, a map, a dashboard and a chart that have a part of these are held back', async (assert) => {
    await ready(); const shut = [await plan('Zirkonplanen', 'detaljplan', [{ objektid: 'z', objekttyp: 'planomrade', beteckning: 'Obsidian', geometri: square(0, 0, 0.004) }, { objektid: 'z1', objekttyp: 'egenskap', formulering: 'Kryptonithöjd 8 meter', beteckning: 'h1', geometri: square(0, 0, 0.002) }]), await table('Zirkonlagret', { namn: ['Obsidianvägen'], geometri: [line(0, 0)] }), await picture('Zirkonbilderna'), await pages('Zirkonsidorna')];
    const by = (/** @type {string} */ name, /** @type {any} */ args) => commands.run(name, args, yes); const mustBe = async (/** @type {Promise<any>} */ p) => { const r = await p; assert.ok(r.ok, r.error); return r.result; };
    // While all is open the person makes a map with the layer, a dashboard with the map and a chart of the closed table; then the four are closed.
    await mustBe(by('create_map', { dataset: 'Skolor', name: 'Granskolorna', basemap: 'none' })); await mustBe(by('add_map_layer', { chart: 'Granskolorna', dataset: 'Zirkonlagret' })); await mustBe(by('create_map', { dataset: 'Vägar', name: 'Granvägarna', basemap: 'none' }));
    await mustBe(by('create_dashboard', { name: 'Grantavlan', charts: ['Granskolorna', 'Granvägarna'], columns: 2 })); await mustBe(by('create_dashboard', { name: 'Granvägstavlan', charts: ['Granvägarna'], columns: 1 }));
    const draw = (/** @type {string} */ name, /** @type {any} */ args) => alone(() => outside(name, args, 0, Object.assign({ pictures }, free)));
    const mixed = /** @type {any[]} */ ([['render_chart', { chart: 'Granskolorna', format: 'png' }], ['render_dashboard', { dashboard: 'Grantavlan' }], ['render_map', { dataset: 'Zirkonlagret' }], ['render_map', { dataset: 'Zirkonplanen' }], ['render_page', { dataset: 'Zirkonbilderna' }], ['render_page', { dataset: 'Zirkonsidorna', page: 1 }], ['change_map', { chart: 'Granskolorna', legend: true }], ['add_map_layer', { chart: 'Granvägarna', dataset: 'Zirkonlagret' }], ['query_plan', { dataset: 'Zirkonplanen', tool: 'list_provisions' }], ['query_layer', { dataset: 'Zirkonlagret', tool: 'list_features' }]]); const reads = mixed.filter(([name]) => !/^(change|add)/.test(name));
    for (const [name, args] of reads) { const got = await draw(name, args); assert.ok(got.ok, `open, ${name}: ${got.error}`); }
    for (const d of shut) await world.close(d.id); const nobody = { chart: 'Finnsinte', dashboard: 'Finnsinte', dataset: 'Finnsinte' };
    for (const [name, args] of mixed) { const got = await draw(name, args); assert.ok(!got.ok && !got.result && !SECRET.test(JSON.stringify(got)), `${name} ${JSON.stringify(args)}: ${JSON.stringify(got).slice(0, 300)}`); const none = Object.fromEntries(Object.entries(args).map(([k, v]) => [k, SECRET.test(String(v)) || (k !== 'dataset' && v === 'Granskolorna') || v === 'Grantavlan' ? /** @type {any} */ (nobody)[k] : v])); assert.deepEqual(JSON.parse(JSON.stringify(await draw(name, none))), JSON.parse(JSON.stringify(got)), name + ': as a name of nothing'); }
    for (const [name, args] of /** @type {any[]} */ ([['render_chart', { chart: 'Granvägarna', format: 'png' }], ['render_dashboard', { dashboard: 'Granvägstavlan' }]])) { const got = await draw(name, args); assert.ok(got.ok, `the open one, ${name}: ${got.error}`); }
    for (const type of ['charts', 'dashboards', 'maps']) { const got = await outside('list_items', { type }); assert.ok(!SECRET.test(JSON.stringify(got)) && !/Granskolorna|Grantavlan/.test(JSON.stringify(got)), type + ': ' + JSON.stringify(got).slice(0, 300)); }
    const got = await askAll(); D.log('ai-world', got.not.join('\n')); assert.deepEqual(got.leaks, []); assert.ok(got.ok.length >= 80, `${got.ok.length} answered; not: ${got.not.join(' | ')}`); return `${got.ok.length} of ${examples.length} answered`;
  }, 300000);

  test('ai-world: the facts of a closed table are not sent from the AI panel to a model in the cloud, and are to one on the computer', async (assert) => {
    await ready(); const providers = D.require('ai/providers'); const real = [providers.chat, providers.list]; const sent = /** @type {string[]} */ ([]); let host = 'https://ai.example.test'; providers.list = async () => [{ id: 'pc', name: 'Moln', baseUrl: host, model: 'm', kind: 'openai' }]; providers.chat = async (/** @type {any} */ _p, /** @type {any} */ req) => { sent.push(JSON.stringify(req)); return { text: 'klart', content: [], toolCalls: [], usage: { input: 1, output: 1 } }; };
    const facts = await table('Zirkontomterna', { namn: ['Obsidianhuset'], geometri: [square(0, 0)] }); await world.close(facts.id); const open = await table('Grantomterna', { namn: ['Granhuset'], geometri: [square(0, 0)] });
    const ask = async (/** @type {string} */ id) => {
      sent.length = 0; const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, { datasetId: ids.Huset, mode: 'build', brief: 'Ett hus' }); document.body.appendChild(panel.el); const until = async (/** @type {() => any} */ fn) => { for (const end = performance.now() + 15000; !fn(); await new Promise((ok) => { setTimeout(ok, 20); })) if (performance.now() > end) throw new Error('timeout: ' + fn); };
      try { await until(() => panel.state.providers.length); await panel.addFacts(id); const text = panel.state.question; const button = panel.el.querySelector('[data-ai-ask]'); assert.ok(button, 'the button'); button.click(); await until(() => (panel.state.error || panel.state.answer || panel.state.usage) && !panel.state.busy); return { text, error: panel.state.error }; } finally { panel.destroy(); panel.el.remove(); }
    };
    try {
      const no = await ask(facts.id); assert.ok(no.text.includes('Obsidianhuset') && no.error.includes('Vanadinprojektet') && !sent.length, `the person is told, and nothing is sent: ${no.error} ${sent.length}`);
      const fine = await ask(open.id); assert.ok(!fine.error && sent.some((x) => x.includes('Granhuset')) && !SECRET.test(sent.join()), 'the open ones are sent: ' + fine.error);
      host = 'http://127.0.0.1:11434/v1'; const near = await ask(facts.id); assert.ok(!near.error && sent.some((x) => x.includes('Obsidianhuset')), 'a model on the computer reads them: ' + near.error);
    } finally { [providers.chat, providers.list] = real; }
    assert.ok(t); return 'ok';
  }, 120000);

  test('ai-world: clean up', async (assert) => { if (world) await world.end(); const marks = D.require('data/ai-marks'); for (const id of marks.ids()) marks.clear(id); /* no app is open here to let go of them */ assert.ok(true); return 'ok'; }, 120000);
})();
