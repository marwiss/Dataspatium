// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Anpassa rummet till väggarna the whole way (P-3106): two sides have each moved a wall of the same room, the person chooses a side for what
 * they disagree on, and the room with walls from both has its button where the choice was made: in Dela, on GitHub and in Jämför versioner.
 * The wheel is stubbed there; with the real Pyodide (`?python=1` or cached components) the core makes the three files and fits the room.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base'); const datasets = D.require('data/datasets'); const importer = D.require('io/import'); const overlays = D.require('ui/overlays');
  const enc = new TextEncoder(); const dec = new TextDecoder(); const g = (/** @type {string} */ n) => '1RoomFit' + n.padStart(14, '0');
  const until = async (/** @type {() => any} */ f, /** @type {string} */ what, /** @type {() => any} */ why = () => '') => { for (let i = 0; i < 1200; i++) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 25)); } throw new Error('no ' + what + ': ' + why()); };

  /** Kitchen and living room with a wall between and one at the far side; all that hangs on the inner wall follows it, `mine` as an app that moves the wall alone. @param {{x?: number, far?: number, mine?: number}} [o] */
  const house = (o = {}) => {
    const x = o.x || 6000; const wall = o.mine || x;
    const at = (/** @type {number} */ k, /** @type {string} */ point) => [`#${k}=IFCLOCALPLACEMENT($,#${k + 1});`, `#${k + 1}=IFCAXIS2PLACEMENT3D(#${k + 2},$,$);`, `#${k + 2}=IFCCARTESIANPOINT((${point}));`];
    const area = (/** @type {number} */ k, /** @type {number} */ room, /** @type {number} */ v) => [`#${k}=IFCQUANTITYAREA('NetFloorArea',$,$,${v}.,$);`, `#${k + 1}=IFCELEMENTQUANTITY('${g(String(k + 1))}',$,'Qto_SpaceBaseQuantities',$,$,(#${k}));`, `#${k + 2}=IFCRELDEFINESBYPROPERTIES('${g(String(k + 2))}',$,$,$,(#${room}),#${k + 1});`];
    const bound = (/** @type {number} */ k, /** @type {number} */ room, /** @type {number} */ by, /** @type {number} */ p) => [`#${k}=IFCRELSPACEBOUNDARY1STLEVEL('${g(String(k))}',$,'B${k}',$,#${room},#${by},#${k + 1},.PHYSICAL.,.INTERNAL.,$);`, `#${k + 1}=IFCCONNECTIONSURFACEGEOMETRY(#${k + 2},$);`, `#${k + 2}=IFCPLANE(#${k + 3});`, `#${k + 3}=IFCAXIS2PLACEMENT3D(#${k + 4},$,$);`, `#${k + 4}=IFCCARTESIANPOINT((${p}.,0.,0.));`];
    return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('m.ifc','2026-12-01T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4X3_ADD2'));\nENDSEC;\nDATA;\n${[
      `#1=IFCPROJECT('${g('1')}',$,'Projekt',$,$,$,$,(#4),#3);`, '#2=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#3=IFCUNITASSIGNMENT((#2));', "#4=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#5,$);", '#5=IFCAXIS2PLACEMENT3D(#6,$,$);', '#6=IFCCARTESIANPOINT((0.,0.,0.));',
      `#10=IFCWALL('${g('10')}',$,'Bortre',$,$,#11,$,$,$);`, ...at(11, `${o.far || 0}.,0.,0.`), `#30=IFCWALL('${g('30')}',$,'Inre',$,$,#24,$,$,$);`, ...at(24, `${wall}.,0.,0.`),
      `#50=IFCSPACE('${g('50')}',$,'101',$,$,#51,$,'Kitchen',.ELEMENT.,.INTERNAL.,$);`, ...at(51, '0.,0.,0.'), `#60=IFCSPACE('${g('60')}',$,'102',$,$,#61,$,'Living',.ELEMENT.,.INTERNAL.,$);`, ...at(61, `${x}.,0.,0.`),
      ...area(70, 50, x / 100), ...area(80, 60, 120 - x / 100), ...bound(100, 50, 30, x), ...bound(110, 60, 30, x), ...bound(120, 50, 10, o.far || 0),
    ].join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
  };
  const BASE = house(); const OURS = house({ mine: 5600 }); const THEIRS = house({ x: 6400, far: -900 });

  /** A model that is BASE with OURS as a step after it, and with the wheel answering fit_spaces; the person says yes. @param {string} name @param {(o: any) => Promise<any>} fn */
  async function sides(name, fn) {
    await D.ensure(['cde', 'draw', 'recipes', 'ai', 'dela', 'bearbeta', 'engines']); const recipes = D.require('data/recipes'); const { bridge } = D.require('data/python-bridge');
    const ds = await importer.run(new File([BASE], 'hus.ifc', { type: 'application/x-step' }), { format: 'model' }, null, name); const real = { run: bridge.runIfcChangeset, state: bridge.state, ask: overlays.dialog.confirm }; /** @type {string[]} */ const asked = []; /** @type {any[]} */ const sent = [];
    const text = async () => dec.decode((await D.require('data/model').original(ds.id)).bytes);
    bridge.runIfcChangeset = async (/** @type {any[]} */ changes) => { sent.push(changes); return /** @type {any} */ ({ bytes: enc.encode((await text()).replace("'NetFloorArea',$,$,64.", "'NetFloorArea',$,$,65.")), info: { changed: 1, file: 'hus.ifc', notes: ["space 101 'Kitchen' was fitted to the walls round it: 65.00 m² where it had 64.00 m², 1.00 m² more"] }, log: [] }); };
    overlays.dialog.confirm = async (/** @type {string} */ x) => { asked.push(x); return true; };
    try {
      D.require('data/ifc-ops').hold(ds.id, enc.encode(OURS), 'hus.ifc'); await recipes.apply(ds.id, 'ifc_stored', { version: 1, renumbered: 0 }, { logAction: 'refresh', description: 'Inre flyttad' });
      return await fn({ id: ds.id, asked, sent, text, meta: () => datasets.get(ds.id), marks: () => recipes.undoMarks(ds.id).length, undo: () => recipes.undo(ds.id) });
    } finally { bridge.runIfcChangeset = real.run; bridge.state = real.state; overlays.dialog.confirm = real.ask; await datasets.remove(ds.id).catch(() => {}); }
  }
  /** The kitchen's button in `root` pressed, answered with yes and undone. @param {any} assert @param {any} o sides' @param {() => any} root @param {() => void} redraw */
  async function pressed(assert, o, root, redraw) {
    const row = await until(() => root().querySelector('[data-room-fit]'), 'room with a button', () => root().textContent.slice(0, 600)); assert.equal(root().querySelectorAll('[data-room-fit]').length, 1, 'the kitchen alone');
    assert.equal(row.getAttribute('data-room-fit-guid'), g('50')); assert.ok(row.textContent.includes('Bortre') && row.textContent.includes('Inre'), row.textContent);
    const state = () => root().querySelector('[data-room-fit]').getAttribute('data-room-fit'); const n = o.marks(); const calls = o.sent.length; row.querySelector('[data-room-fit-do]').click();
    await until(() => state() === 'done' || state() === 'failed', 'answer', () => root().textContent.slice(0, 600)); assert.equal(state(), 'done', root().textContent.slice(0, 900));
    assert.ok(/65[.,]00/.test(o.asked[o.asked.length - 1]) && /1[.,]00/.test(o.asked[o.asked.length - 1]), o.asked.join(' | ')); assert.deepEqual([o.sent[calls][0].tool, o.sent[calls][0].ids, o.marks()], ['fit_spaces', [g('50')], n + 1]); assert.ok((await o.text()).includes("'NetFloorArea',$,$,65."), 'the model has the new area');
    await o.undo(); redraw(); await until(() => state() === 'due', 'room that waits again once undone'); assert.equal(o.marks(), n); assert.ok((await o.text()).includes("'NetFloorArea',$,$,64."));
  }
  /** Mine for every conflict of the list in `root`, and Slå ihop. @param {any} root */
  function mine(root) { for (const x of root.querySelectorAll('[data-cde-merge-pick]')) { x.value = 'ours'; x.dispatchEvent(new Event('change', { bubbles: true })); } const b = root.querySelector('[data-cde-merge-apply]'); (b.querySelector('button') || b).click(); }

  /** A server with BASE as version 1 and THEIRS as version 2, the model a copy of 1. @param {any} o @param {string} name @param {(c: any, server: any, world: any) => Promise<any>} fn */
  async function served(o, name, fn) {
    const server = D.require('tests/fixtures/version-server'); const opencde = D.require('api/families/opencde'); const base = 'dataspatium-asset://tests/roomfit-' + name; const world = server.create({ [base]: 'anna' }); let c = /** @type {any} */ (null);
    try {
      c = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: base, clientId: 'dataspatium', clientSecret: '' })).connector; await opencde.login(c, { popup: world.signIn, redirectUri: server.REDIRECT });
      world.store(enc.encode(BASE), 'bo', '', null, null); world.store(enc.encode(THEIRS), 'bo', 'Bortre flyttad', 1, null); const d = await o.meta();
      await datasets.updateMeta(o.id, { source: Object.assign({}, d.source || { kind: 'file' }, { cde: { connectorId: c.id, connectorName: c.name, host: 'tests', projectId: server.PROJECT, projectName: 'Versionshuset', kind: 'document', documentId: server.DOC, versionIndex: 1, fetchedAt: new Date().toISOString() } }) });
      return await fn(c, server, world);
    } finally { world.stop(); if (c) { await opencde.logout(c).catch(() => {}); await D.require('api/connectors').remove(c.id); } }
  }

  test('room fit after a merge: in Jämför versioner the join tells of the room, and its button fits it as a step that is undone', async (assert) => {
    await sides('Rum i Jämför', (o) => served(o, 'compare', async () => {
      const work = D.require('data/work-copies'); const r = await work.join(o.id); assert.equal(r.state, 'conflicts');
      const compare = D.require('ui/bearbeta/model-compare'); let panel = compare.create({ shell: { log() {} } }, await o.meta(), { preview: () => {}, conflict: { join: true, latest: 2, clashes: r.conflicts } }); document.body.appendChild(panel.el);
      try {
        await panel.ready; assert.ok(panel.el.querySelector('[data-compare-fits]').hidden, 'nothing before the choice'); panel.picks['*'] = 'ours'; const done = await panel.settle(); assert.equal(done && done.state, 'joined', panel.state.error);
        assert.deepEqual(done.outlines.map((/** @type {any} */ x) => [x.guid, x.walls.length]), [[g('50'), 2]], 'the join answers with the room'); await pressed(assert, o, () => panel.el.querySelector('[data-compare-fits]'), () => {});
        // The model's version is another now, and Bearbeta begins the panel anew: the room is still there, until the join is taken back.
        const old = panel.version; panel.destroy(); panel.el.remove(); panel = compare.create({ shell: { log() {} } }, await o.meta(), { preview: () => {} }); document.body.appendChild(panel.el); await panel.ready; assert.ok(panel.version !== old);
        await pressed(assert, o, () => panel.el.querySelector('[data-compare-fits]'), () => {}); await o.undo(); await until(() => panel.el.querySelector('[data-compare-fits]').hidden, 'end to it when the join is taken back');
      } finally { panel.destroy(); panel.el.remove(); }
    }));
    return 'ok';
  }, 90000);

  test('room fit after a merge: Dela offers it in the merge made before a proposal goes', async (assert) => {
    await sides('Rum i Dela', (o) => served(o, 'dela', async () => {
      let shown = await o.meta(); const words = D.require('ui/share/change-proposal'); const ops = D.require('data/ifc-ops'); const real = { ask: words.askWords, between: ops.proposalBetween };
      const ctx = { ui: { button: D.require('ui/basic').button, toast: { show() {} }, dialog: { confirm: async () => true, open: async () => false } }, shell: { log() {}, activate() {} }, services: { exporter: D.require('io/export'), files: D.require('platform/files') }, store: { get: () => ({ datasets: [shown] }), set() {}, subscribe: () => () => {} } };
      const dela = D.require('ui/share/cde-send').create(ctx, { dataset: () => shown }); document.body.appendChild(dela.el);
      words.askWords = async () => null; ops.proposalBetween = async () => /** @type {any} */ ({ changes: [{ op: 'set', guid: 'x', attribute: 'Name', new: 'x' }], truncated: false, instances: 0, unexpressed: {} });
      try {
        await dela.start(); await until(() => !dela.state.busy && dela.state.connector, 'connection', () => dela.state.error); Object.assign(dela.state, { steps: { steps: ['ifc_stored'], labels: [], descriptions: ['Inre flyttad'] }, stepsFor: o.id }); await dela.propose();
        const box = (/** @type {string} */ s) => dela.el.querySelector(`[data-cde-merge="${s}"]`); const why = () => dela.state.error + ' ' + JSON.stringify(dela.state.merge || {}).slice(0, 500);
        mine(await until(() => box('conflicts'), 'conflicts in Dela', why)); await until(() => box('clean') && !dela.state.busy, 'clean merge in Dela', why); shown = await o.meta();
        await pressed(assert, o, () => box('clean') || dela.el, () => dela.render()); assert.ok(D.require('data/ifc-merge').standing(o.id, dela.state.merge.mark), 'and the merge can still be made again');
      } finally { words.askWords = real.ask; ops.proposalBetween = real.between; dela.destroy(); dela.el.remove(); }
    }));
    return 'ok';
  }, 90000);

  test('room fit after a merge: the GitHub card offers it when the base branch had moved the other wall', async (assert) => {
    await sides('Rum på GitHub', async (o) => {
      const workspace = D.require('data/workspace'); const secrets = D.require('api/secrets'); const github = D.require('platform/storage/github'); const proposing = D.require('ui/share/github-propose'); const had = { config: await workspace.githubConfig(), key: secrets.get(proposing.GITHUB_KEY) };
      const gh = D.require('tests/fixtures/github').fake(); const path = `dataspatium/datasets/${o.id}.ifc`; const config = { repo: 'test/data', branch: 'main', path: 'dataspatium' };
      const ctx = { ui: { button: D.require('ui/basic').button, toast: overlays.toast, dialog: { open: async () => true } }, shell: { log() {} }, services: { exporter: D.require('io/export'), workspace }, store: { get: () => ({ datasets: [] }) } }; let panel = /** @type {any} */ (null);
      try {
        await workspace.setGithubConfig(config); secrets.set(proposing.GITHUB_KEY, { token: 'good' }); await gh.commitTo('main', { [path]: BASE }, 'Basen');
        const d = await o.meta(); await datasets.updateMeta(o.id, { source: Object.assign({}, d.source || {}, { github: { repo: 'test/data', branch: 'main', path, blob: await github.blobSha(enc.encode(BASE)) } }) }); await gh.commitTo('main', { [path]: THEIRS }, 'Bortre flyttad');
        const meta = await o.meta(); panel = proposing.create(ctx, { dataset: () => meta, config: () => config, fetch: gh.fetch, now: () => new Date('2026-12-26T12:00:00Z') }); document.body.appendChild(panel.el);
        await panel.propose({ title: 'Inre', description: 'Inre flyttad', message: 'Flytta' }); const s = panel.state(o.id); const box = (/** @type {string} */ x) => panel.el.querySelector(`[data-github-merge="${x}"]`); const why = () => s.error + ' ' + JSON.stringify(s.merge || {}).slice(0, 500);
        mine(await until(() => box('conflicts'), 'conflicts on GitHub', why)); await until(() => box('clean') && !s.busy, 'clean merge on GitHub', why); await pressed(assert, o, () => box('clean') || panel.el, () => panel.render && panel.render());
      } finally { if (panel) { if (panel.destroy) panel.destroy(); panel.el.remove(); } await workspace.setGithubConfig(had.config || { repo: '', branch: '', path: '' }); secrets.set(proposing.GITHUB_KEY, had.key || {}); }
    });
    return 'ok';
  }, 90000);

  test('room fit after a merge: with Python, two sides move a wall each of the core\'s own house, and the room is fitted to both; rooms without a wall between, and one that a wall parts, are refused in words', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    await D.ensure(['draw', 'recipes', 'ai', 'cde', 'engines']); const { bridge } = D.require('data/python-bridge'); await bridge.start(); const recipes = D.require('data/recipes'); const fitter = D.require('ui/bearbeta/room-fit'); const ifcMerge = D.require('data/ifc-merge');
    const made = await bridge.run(['import ifc_model_ops as core, ifcopenshell', 'm = core.new_model(schema="IFC4")', 'def go(x, *ops):', '    cs = core.ChangeSet(x); cs.apply(list(ops)); return x',
      'w = lambda n, a, b: {"tool": "create_wall", "storey": "Plan 1", "start": a, "end": b, "thickness": 0.2, "height": 3, "name": n}',
      'go(m, {"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}], "grid": None}, w("S", [0, 0], [10, 0]), w("E", [10, 0], [10, 8]), w("N", [10, 8], [0, 8]), w("W", [0, 8], [0, 0]), w("P", [5, 0], [5, 8]))',
      'go(m, {"tool": "create_spaces", "storey": "Plan 1", "rooms": [{"at": [2, 4], "index": None, "name": "A", "long_name": None, "number": "101"}, {"at": [8, 4], "index": None, "name": "B", "long_name": None, "number": "102"}], "height": 3})',
      'text = m.to_string(); g = {x.Name: x.GlobalId for x in m.by_type("IfcWall")}', 'def moved(*ops):', '    return go(ifcopenshell.file.from_string(text), *[{"tool": "edit_element", "id": g[n], "start": a, "end": b} for n, a, b in ops]).to_string()',
      // Mine moves the wall between the rooms; theirs the same wall otherwise, and the west wall with the two that meet it.
      'sides = [text, moved(("P", [6, 0], [6, 8])), moved(("P", [4, 0], [4, 8]), ("S", [-2, 0], [10, 0]), ("N", [10, 8], [-2, 8]), ("W", [-2, 8], [-2, 0]))]', 'print("@@@".join(sides))'].join('\n'));
    const files = made.entries.filter((/** @type {any} */ e) => e.kind === 'stdout').map((/** @type {any} */ e) => e.text).join('').split('@@@').map((/** @type {string} */ x) => enc.encode(x.trim() + '\n')); assert.equal(files.length, 3, JSON.stringify(made.entries).slice(0, 900));
    const ds = await importer.run(new File([files[1]], 'rum.ifc'), { format: 'model' }, null, 'Rum från två sidor'); const real = overlays.dialog.confirm; let asked = ''; overlays.dialog.confirm = async (/** @type {string} */ x) => { asked = x; return true; };
    try {
      const result = await ifcMerge.merge(files[0], files[1], files[2], { choices: { '*': 'ours' } }); assert.ok(result.ok, JSON.stringify(result.conflicts).slice(0, 400)); const rows = fitter.rowsOf(result); const said = [`${rows.length} rooms told of`];
      await ifcMerge.adopt(ds.id, result, { description: 'x' }); const mark = recipes.undoMark(ds.id); const text = dec.decode((await D.require('data/model').original(ds.id)).bytes); const roomOf = (/** @type {string} */ n) => (new RegExp(`=IFCSPACE\\('([^']+)',[^,]*,'${n}'`).exec(text) || [])[1]; const wallOf = (/** @type {string} */ n) => (new RegExp(`=IFCWALL\\('([^']+)',[^,]*,'${n}'`).exec(text) || [])[1];
      const [west] = rows.filter((/** @type {any} */ x) => x.guid === roomOf('101')); assert.ok(west, 'the west room has walls from both: ' + JSON.stringify(result.outlines)); await fitter.fit(ds.id, west, { mark });
      // From the west wall's inner face at x = -1.9 to the wall between at 5.9: 7.8 by 7.8 m.
      assert.equal(west.state, 'done', west.text); assert.ok(/60[.,]84/.test(west.text), west.text); said.push(west.text); const other = fitter.rowsOf({ outlines: [{ guid: roomOf('102'), name: '102', walls: ['E', 'P'] }] })[0]; await fitter.fit(ds.id, other, { mark }); assert.equal(other.state, 'done', other.text); said.push(other.text);
      assert.ok(ifcMerge.standing(ds.id, mark), 'the merge stands with the rooms fitted'); await ifcMerge.takeBack(ds.id, mark); assert.equal(recipes.undoMarks(ds.id).length, 0, 'and all goes back at once'); assert.ok(asked);
      const refused = async (/** @type {any} */ op) => { await recipes.apply(ds.id, 'ifc_changeset', { changes: JSON.stringify([op]) }, { description: 'x' }); const [r] = fitter.rowsOf({ outlines: [{ guid: roomOf('101'), name: '101', walls: ['P'] }] }); const n = recipes.undoMarks(ds.id).length; await fitter.fit(ds.id, r); assert.deepEqual([r.state, recipes.undoMarks(ds.id).length], ['failed', n], r.text); assert.ok(!/keeps its outline|join_spaces|split_space/.test(r.text), r.text); said.push(r.text); await recipes.undo(ds.id); return r.text; };
      const a = await refused({ tool: 'delete_elements', ids: [wallOf('P')], confirm: true }); const b = await refused({ tool: 'create_wall', storey: 'Plan 1', start: [0, 4], end: [6, 4], thickness: 0.2, height: 3, name: 'T' }); assert.ok(a !== b);
      return 'ok: ' + said.join(' | ');
    } finally { overlays.dialog.confirm = real; await datasets.remove(ds.id).catch(() => {}); }
  }, 600000);
})();
