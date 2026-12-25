// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Öppna i FreeCAD and Öppna i Bonsai (PLAN 21, B-91) against a fake bridge (api/bridge's transport; no program, no
 * network): the bridge's edit routes only with --allow-edit and the buttons only for the programs it found; the file that goes out
 * always with the STEP id guard, of the highest id the model or the file has had (F193 a beyond F70 d), and the check of what comes back (an id the model has had given
 * to something new, a GlobalId changed on an old id, a lost guard; LD-63); a question after each save, a yes as the undoable step
 * ifc_edited that a proposal carries, a no that waits for the next save, a warning when the model changed in the app meanwhile, the
 * program's end and Avsluta redigeringen; and the polling, which asks nothing and pauses without the consent kept for good.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('bridge.url');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const bridge = D.require('api/bridge');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const fixtures = D.require('tests/fixtures/ifc');
  const basic = D.require('ui/basic');
  const overlays = D.require('ui/overlays');
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const TOKEN = 'redigera-token';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(20); }
  }
  const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000))); return btoa(s); };
  const unb64 = (text) => { const s = atob(text); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; };

  /** The protocol of tools/db_bridge.py's /edit, in memory: `save` is the program saving, `end` the program closing. */
  function fakeBridge(options = {}) {
    const srv = { calls: [], edits: new Map(), seq: 0, edit: options.edit === undefined ? { freecad: true, bonsai: false } : options.edit };
    const json = (status, obj) => ({ ok: status >= 200 && status < 300, status, json: async () => obj });
    const shown = (e) => ({ id: e.id, app: e.app, name: e.name, path: 'C:\\Temp\\dataspatium-edit-x\\' + e.id + '\\' + e.name, state: e.closedBy ? 'closed' : 'open', closedBy: e.closedBy, saves: e.saves, mtime: e.mtime, size: e.bytes.length });
    srv.transport = async (url, init) => {
      const path = new URL(url).pathname;
      const body = init.body ? JSON.parse(init.body) : null;
      srv.calls.push({ path, method: init.method, body });
      if ((init.headers || {}).Authorization !== 'Bearer ' + TOKEN) return json(401, { error: 'Fel eller saknad token' });
      if (path === '/') return json(200, { name: 'Dataspatium-databasbrygga', version: '2.9.0', platform: 'windows', allowWrite: false, kinds: ['sqlite'], maxRows: 100000, fetch: true, commands: false, edit: srv.edit });
      if (path.startsWith('/edit')) {
        if (!srv.edit) return json(403, { error: 'Bryggan startades utan --allow-edit: den öppnar inga modeller i andra program' });
        if (path === '/edit' && init.method === 'POST') {
          if (!srv.edit[body.app]) return json(409, { error: 'Blender hittades inte på datorn. Starta bryggan med --blender och sökvägen till programmet.' });
          const id = 'e' + (++srv.seq) + '-0000abcd';
          const e = { id, app: body.app, name: String(body.name).replace(/[^\w .-]+/g, '_'), sent: unb64(body.bytes), bytes: unb64(body.bytes), saves: 0, mtime: null, closedBy: null };
          srv.edits.set(id, e);
          return json(201, shown(e));
        }
        const m = /^\/edit\/([^/]+)(\/file|\/close)?$/.exec(path);
        const e = m ? srv.edits.get(decodeURIComponent(m[1])) : null;
        if (!e) return json(404, { error: 'Okänd redigering' });
        if (m[2] === '/close') { e.closedBy = 'app'; return json(200, Object.assign(shown(e), { removed: true })); }
        if (m[2] === '/file') return e.closedBy === 'app' ? json(410, { error: 'Redigeringen är avslutad' }) : json(200, { name: e.name, saves: e.saves, mtime: e.mtime, size: e.bytes.length, bytes: b64(e.bytes) });
        return json(200, shown(e));
      }
      return json(404, { error: 'Okänd sökväg ' + path });
    };
    srv.save = (id, bytes) => { const e = srv.edits.get(id); e.bytes = bytes; e.saves++; e.mtime = '2026-11-29T14:0' + e.saves + ':00'; };
    srv.end = (id) => { srv.edits.get(id).closedBy = 'program'; };
    return srv;
  }

  const created = [];
  async function modelOf(name) {
    const meta = await importer.run(fixtures.ifcFile({ name: name + '.ifc' }), { format: 'model' }, null, name);
    created.push(meta.id);
    return meta;
  }
  const model = () => D.require('data/model');
  /** The model's file, or '' while a step is replacing it (a look in between finds none). */
  const fileOf = async (id) => { const own = await model().original(id); return own ? dec.decode(own.bytes) : ''; };
  const topOf = (text) => Math.max(...Array.from(text.matchAll(/^#(\d+)=/gm), (m) => Number(m[1])));
  /** The text with records added at the end of DATA. */
  const withRecords = (text, records) => text.replace(/ENDSEC;\s*END-ISO-10303-21;\s*$/, records.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n');
  async function connect(srv) {
    bridge.setTransport(srv.transport);
    await bridge.disconnect();
    await bridge.connect('127.0.0.1:8731', TOKEN);
  }
  /** A shell context whose dialogs answer from `answers` (true: take in) and are kept in `asked`. */
  function context(answers, asked) {
    return {
      ui: { button: basic.button, toast: overlays.toast, dialog: { open: async (o) => { asked.push(o); return answers.length ? answers.shift() : false; }, confirm: async () => true } },
      shell: { log() {} },
    };
  }
  const textOf = (el) => (el ? el.textContent : '');

  test('edit apps: the bridge opens a model only with --allow-edit, and the buttons show only for the programs it found', async (assert) => {
    await D.ensure(['bearbeta']);
    const editApps = D.require('ui/bearbeta/edit-apps');
    const ds = await modelOf('Redigera knappar');
    const ctx = context([], []);
    try {
      await bridge.disconnect();
      assert.equal(bridge.editPrograms(), null, 'no bridge, no programs');
      assert.equal(editApps.panel(ctx, ds), null, 'and no buttons');
      const without = fakeBridge({ edit: false });
      await connect(without);
      assert.equal(bridge.editPrograms(), null, 'a bridge started without --allow-edit');
      assert.equal(editApps.panel(ctx, ds), null, 'shows no buttons');
      let err = null;
      try { await bridge.editStart('freecad', 'x.ifc', enc.encode('x')); } catch (e) { err = e; }
      assert.ok(err && err.status === 403 && err.message === t('bridge.err.noedit'), 'its 403 in the app\'s words: ' + (err && err.message));
      const srv = fakeBridge();
      await connect(srv);
      assert.deepEqual(bridge.editPrograms(), { freecad: true, bonsai: false, qgis: false }, 'from the description read at connect (a bridge before 2.10.0 names no qgis)');
      const el = editApps.panel(ctx, ds);
      assert.ok(el && el.querySelector('[data-edit-open="freecad"]') && !el.querySelector('[data-edit-open="bonsai"]'), 'only the program the bridge found');
      assert.equal(el.querySelector('[data-edit-open="freecad"]').getAttribute('label'), t('editapp.open', { app: 'FreeCAD' }));
      assert.ok(el.querySelector('[data-edit-open="freecad"]').getAttribute('title'), 'with a tip');
      srv.edit = { freecad: true, bonsai: true };
      await bridge.info(true);
      assert.ok(editApps.panel(ctx, ds).querySelector('[data-edit-open="bonsai"]'), 'both when both are found');
      const calls = srv.calls.length;
      editApps.panel(ctx, ds);
      assert.equal(srv.calls.length, calls, 'drawing the buttons asks nothing of the bridge');
      return 'ok';
    } finally { await bridge.disconnect(); bridge.setTransport(null); }
  });

  test('edit apps: the file goes out with the id guard always, of the highest id the model or the file has had, and what comes back is checked for reused ids, a new GlobalId on an old id and a lost guard', async (assert) => {
    const ifcEdit = D.require('data/ifc-edit');
    const ds = await modelOf('Redigera id');
    const own = await fileOf(ds.id);
    const top = topOf(own);
    let out = await ifcEdit.outgoing(ds.id);
    const atTop = `#${top + 1}=IFCDOCUMENTREFERENCE($,'${top}','StepIdGuard',$,$);`;
    assert.ok(out.guarded && dec.decode(out.bytes) === own.replace(/ENDSEC;\s*END-ISO-10303-21;\s*$/, atTop + '\nENDSEC;\nEND-ISO-10303-21;\n'), 'a guard of the file\'s highest id also when nothing was deleted (F193 a)');
    const step = D.require('data/ifc-step');
    assert.equal(await step.withGuard(out.bytes, top + 1, { always: true }), null, 'a file that ends on a guard goes as it is');
    assert.equal(await step.withGuard(enc.encode(own), top), null, 'F70 d alone writes none when nothing was deleted');
    await model().raiseMaxId(ds.id, top + 50);
    out = await ifcEdit.outgoing(ds.id);
    const sent = dec.decode(out.bytes);
    const guard = `#${top + 51}=IFCDOCUMENTREFERENCE($,'${top + 50}','StepIdGuard',$,$);`;
    assert.ok(out.guarded && sent === own.replace(/ENDSEC;\s*END-ISO-10303-21;\s*$/, guard + '\nENDSEC;\nEND-ISO-10303-21;\n'), 'the guard in the form of F70 d, last in DATA');
    assert.equal(await fileOf(ds.id), own, 'the dataset is untouched');
    const facts = await D.require('data/ifc-step').summary(out.bytes);
    assert.equal(facts.maxId, top + 51); assert.equal(facts.entities, (await datasets.get(ds.id)).model.entities, 'the guard is no part of the model');
    // A program that kept the ids: a name changed and a new instance above the floor.
    const wall = /^#(\d+)=IFCWALL\('([0-9A-Za-z_$]{22})',#\d+,'([^']*)'/m.exec(own);
    const renamed = sent.replace(`'${wall[3]}'`, `'Ändrad vägg'`);
    let r = await ifcEdit.check(ds.id, enc.encode(withRecords(renamed, [`#${top + 52}=IFCPROPERTYSINGLEVALUE('Ny',$,IFCLABEL('x'),$);`])));
    assert.deepEqual(r.warnings, [], 'nothing to warn of');
    assert.equal(r.floor, top + 50); assert.equal(r.added, 2, 'the guard and the new instance'); assert.equal(r.reusedCount, 0); assert.equal(r.regidCount, 0); assert.ok(!r.guardLost);
    // A program that numbered from the file's own highest without the guard: an id the model has had, and the guard lost.
    r = await ifcEdit.check(ds.id, enc.encode(withRecords(own, [`#${top + 1}=IFCPROPERTYSINGLEVALUE('Ny',$,IFCLABEL('x'),$);`])));
    assert.equal(r.reusedCount, 1); assert.deepEqual(r.reused, [{ id: top + 1, type: 'IfcPropertySingleValue' }]);
    assert.ok(r.guardLost && r.topAfter === top + 1, 'the history is gone from the file');
    assert.deepEqual(r.warnings, [t('editapp.warn.reused', { n: 1, floor: top + 50, ids: `#${top + 1} IfcPropertySingleValue` }), t('editapp.warn.guard', { floor: top + 50, top: top + 1 })]);
    assert.ok(r.warnings[0] === t('editapp.warn.reused.one', { floor: top + 50, ids: `#${top + 1} IfcPropertySingleValue` }), 'one in the singular');
    // A wall that kept its id but got another GlobalId.
    const other = '3Ny0GlobalId0000000000';
    r = await ifcEdit.check(ds.id, enc.encode(sent.replace(`#${wall[1]}=IFCWALL('${wall[2]}'`, `#${wall[1]}=IFCWALL('${other}'`)));
    assert.equal(r.regidCount, 1); assert.deepEqual(r.regid, [{ id: Number(wall[1]), type: 'IfcWall', before: wall[2], after: other }]);
    assert.deepEqual(r.warnings, [t('editapp.warn.regid', { n: 1, ids: `#${wall[1]} IfcWall` })]);
    return 'ok';
  }, 30000);

  test('edit apps: each save is asked about, a yes is an undoable new version that a proposal carries, a no waits for the next save', async (assert) => {
    await D.ensure(['bearbeta', 'recipes']);
    const editApps = D.require('ui/bearbeta/edit-apps');
    const recipes = D.require('data/recipes');
    const ifcOps = D.require('data/ifc-ops');
    const ds = await modelOf('Redigera sparningar');
    const own = await fileOf(ds.id);
    const srv = fakeBridge();
    const answers = []; const asked = [];
    const ctx = context(answers, asked);
    editApps.setPace({ open: 25, closed: 25 });
    try {
      await connect(srv);
      const s = await editApps.start(ctx, ds, 'freecad');
      const sent = srv.calls.find((c) => c.path === '/edit' && c.method === 'POST').body;
      assert.equal(sent.app, 'freecad'); assert.equal(sent.name, 'Redigera sparningar.ifc', 'the model\'s file name');
      assert.equal(dec.decode(unb64(sent.bytes)), withRecords(own, [`#${topOf(own) + 1}=IFCDOCUMENTREFERENCE($,'${topOf(own)}','StepIdGuard',$,$);`]), 'the model\'s file with the guard (F193 a)');
      assert.equal(editApps.of(ds.id), s);
      let el = editApps.panel(ctx, ds);
      assert.ok(el.hasAttribute('data-edit-session') && el.querySelector('[data-edit-state="open"]') && el.querySelector('[data-edit-end]') && !el.querySelector('[data-edit-take]'), 'the edit followed, nothing saved yet');
      let refused = null;
      try { await editApps.start(ctx, ds, 'freecad'); } catch (e) { refused = e; }
      assert.ok(refused && refused.message === t('editapp.err.already', { app: 'FreeCAD' }), 'one edit per model');
      let notes = 0;
      const unsubscribe = editApps.subscribe(() => { notes++; });
      await wait(120);
      unsubscribe();
      assert.equal(asked.length, 0, 'no question before a save');
      assert.ok(srv.calls.filter((c) => c.path === '/edit/' + s.id).length >= 2, 'polled meanwhile');
      assert.equal(notes, 0, 'and the inspector is not drawn again while nothing changes');
      // The first save: asked, taken in.
      const first = own.replace("'Vägg 1.1'", "'Vägg ett'");
      assert.ok(first !== own, 'the save changes the model');
      answers.push(true);
      srv.save(s.id, enc.encode(first));
      await waitFor(async () => (await fileOf(ds.id)) === first, 8000, 'the save taken in');
      assert.equal(asked.length, 1, 'asked once');
      assert.equal(asked[0].title, t('editapp.ask.title', { app: 'FreeCAD' }));
      assert.ok(textOf(asked[0].body).includes(t('editapp.ask.text', { app: 'FreeCAD', n: 1, size: D.require('ui/i18n').formatBytes(first.length), when: D.require('ui/i18n').formatDateTime('2026-11-29T14:01:00'), name: ds.name })), 'with the save, its size and time');
      assert.ok(!asked[0].body.querySelector('[data-edit-warnings]'), 'and nothing to warn of');
      assert.equal(asked[0].help, 'cad-bim#öppna-i-freecad-och-bonsai');
      // The step's own entry: another entry may come after it (the save, written a moment later), so it is looked for, not taken last.
      // The step's entry is written a moment after the question is answered under load: it is waited for, not read at once.
      const entry = await waitFor(async () => (await datasets.log(ds.id)).filter((e) => e.details && e.details.op === 'ifc_edited').slice(-1)[0], 8000, 'the step in the history');
      assert.ok(entry.action === 'refresh' && entry.details.op === 'ifc_edited' && entry.details.description === t('editapp.step.description', { app: 'FreeCAD' }), 'in the history, not the recipe');
      assert.ok(!(await recipes.steps(ds.id)).some((x) => x.op === 'ifc_edited'), 'never in the recipe');
      assert.ok((await ifcOps.stepsSinceFetch(ds.id)).steps.includes('ifc_edited'), 'a change of the model\'s own, which a proposal carries');
      const handle = await datasets.ensureOpen(ds.id);
      const names = (await handle.engine.exec("select namn from data where typ = 'IfcWall' order by id"))[0].values.map((v) => v[0]);
      assert.ok(names.includes('Vägg ett'), 'the tables rebuilt from the saved file');
      // Undone in the app: the next save warns that it replaces that change, and a no leaves the model as it is.
      await recipes.undo(ds.id);
      assert.equal(await fileOf(ds.id), own, 'undone');
      answers.push(false);
      srv.save(s.id, enc.encode(first.replace("'Vägg 1.2'", "'Vägg två'")));
      await waitFor(() => asked.length === 2 && !s.asking, 8000, 'the second question');
      const warned = asked[1].body.querySelector('[data-edit-warnings]');
      assert.ok(warned && textOf(warned).includes(t('editapp.merge.ok', { name: ds.name, app: 'FreeCAD' })), 'the model changed in the app meanwhile: merged with the save (PLAN 21)');
      await wait(150);
      assert.equal(asked.length, 2, 'a no is not asked again until the next save');
      assert.equal(await fileOf(ds.id), own, 'and leaves the model');
      el = editApps.panel(ctx, ds);
      assert.ok(textOf(el).includes(t('editapp.state.saves', { n: 2 })) && el.querySelector('[data-edit-take]'), 'saved twice, and the latest can be taken in');
      // Ta in senaste sparningen, and a yes: the app's change (the undo, Vägg 1.1 again) and the program's (Vägg två) are both kept.
      answers.push(true);
      const take = /** @type {HTMLElement} */ (el.querySelector('[data-edit-take] button') || el.querySelector('[data-edit-take]'));
      take.click();
      await waitFor(() => asked.length === 3 && !s.asking, 8000, 'asked again on Ta in senaste sparningen');
      const names2 = async () => { const h2 = await datasets.ensureOpen(ds.id); return (await h2.engine.exec("select namn from data where typ = 'IfcWall' order by id"))[0].values.map((v) => v[0]); };
      await waitFor(async () => (await names2()).includes('Vägg två'), 8000, 'the merge taken in: ' + JSON.stringify(s.error));
      const both = await names2();
      assert.ok(both.includes('Vägg 1.1') && both.includes('Vägg två') && !both.includes('Vägg ett'), 'the undo in the app and the rename in the program are both kept: ' + JSON.stringify(both));
      // The program ends: the edit says so; Avsluta redigeringen closes it in the bridge.
      srv.end(s.id);
      await waitFor(() => s.state === 'closed', 8000, 'the program closed');
      assert.ok(editApps.panel(ctx, ds).querySelector('[data-edit-state="closed"]'), 'shown closed');
      await editApps.end(s);
      assert.ok(srv.calls.some((c) => c.path === `/edit/${s.id}/close` && c.method === 'POST'), 'closed in the bridge');
      assert.equal(editApps.of(ds.id), null, 'no longer followed');
      const polls = srv.calls.length;
      await wait(120);
      assert.equal(srv.calls.length, polls, 'and no longer polled');
      return 'ok';
    } finally { editApps.reset(); editApps.setPace(null); await bridge.disconnect(); bridge.setTransport(null); }
  }, 60000);

  test('edit apps: polling asks nothing: without the consent kept for good the edit pauses until the person continues', async (assert) => {
    await D.ensure(['bearbeta']);
    const editApps = D.require('ui/bearbeta/edit-apps');
    const consent = D.require('platform/consent');
    const ds = await modelOf('Redigera samtycke');
    const srv = fakeBridge();
    const ctx = context([], []);
    const override = localStorage.getItem('dataspatium.consent');
    const kept = await D.require('tests/harness').consentKept('databases');
    const questions = [];
    editApps.setPace({ open: 25, closed: 25 });
    try {
      await connect(srv);
      localStorage.removeItem('dataspatium.consent');
      await consent.set('databases', null);
      consent.setAsker(async (purpose) => { questions.push(purpose); return { allow: true, remember: false }; });
      const s = await editApps.start(ctx, ds, 'freecad');
      assert.deepEqual(questions, ['databases'], 'the start is the person\'s action, and asks');
      await waitFor(() => s.paused, 8000, 'the pause');
      assert.deepEqual(questions, ['databases'], 'the polling asked nothing');
      const calls = srv.calls.filter((c) => c.path === '/edit/' + s.id).length;
      await wait(120);
      assert.equal(srv.calls.filter((c) => c.path === '/edit/' + s.id).length, calls, 'and calls nothing while paused');
      const el = editApps.panel(ctx, ds);
      assert.ok(el.querySelector('[data-edit-resume]') && textOf(el).includes(t('editapp.paused')), 'Fortsätt följa, with why');
      el.querySelector('[data-edit-resume]').click();
      await waitFor(() => srv.calls.filter((c) => c.path === '/edit/' + s.id).length === calls + 1, 8000, 'one look on the click');
      assert.deepEqual(questions, ['databases', 'databases'], 'which may ask');
      await wait(120);
      assert.equal(srv.calls.filter((c) => c.path === '/edit/' + s.id).length, calls + 1, 'and the polling after it asks nothing again');
      return 'ok';
    } finally {
      editApps.reset(); editApps.setPace(null);
      consent.setAsker(null);
      await consent.set('databases', kept);
      if (override !== null) localStorage.setItem('dataspatium.consent', override);
      await bridge.disconnect(); bridge.setTransport(null);
    }
  }, 30000);

  test('edit apps: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
