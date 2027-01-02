// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for an IFC model proposed on GitHub (ui/share/github-propose through platform/storage/github-store, PLAN 0 e) against the
 * in-memory GitHub (tests/fixtures/github-fixture.js; nothing on the net) with cases of IfcMerge's corpus: the model goes, after the
 * review, as one commit on a new branch from the base branch's head and a pull request, once more when the base branch moves
 * meanwhile, to api.github.com alone; a base branch whose file changed since the model's base is merged first and the merge is what
 * goes; a conflict is listed as in Till CDE and nothing goes; the review's choices are applied to the copy that goes; without a
 * token, with a token that may not open pull requests and with a branch that is there already the person is told; and Dela's GitHub
 * tab offers the proposal for a model alone; a model fetched from a GitHub address (io/url-import) goes back to that file, merged
 * against what was fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('github.sync');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const corpus = D.require('tests/fixtures/ifcmerge');
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const recipes = D.require('data/recipes');
  const model = D.require('data/model');
  const workspace = D.require('data/workspace');
  const secrets = D.require('api/secrets');
  const github = D.require('platform/storage/github');
  const basic = D.require('ui/basic');
  const overlays = D.require('ui/overlays');
  const proposing = D.require('ui/share/github-propose');
  const { bridge } = D.require('data/python-bridge');
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const file = (key) => corpus.files[key];
  /** A merged file of the corpus as the app writes it, with the merge as the program that wrote it (P-6). */
  const expected = (key) => file(key).replace("'IfcMerge corpus','IfcMerge corpus 0.1'", `'${D.require('data/ifc-merge').writer()}','IfcMerge corpus 0.1'`);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(25); }
  }
  const fake = (options) => D.require('tests/fixtures/github').fake(options);
  const NOW = () => new Date('2026-11-29T12:34:56Z');
  const WORDS = { title: 'Väggarna', description: 'Två nya väggar.', message: 'Lägg till väggar' };
  const created = [];
  const panels = [];
  let saved = null;
  /** The dialogs opened, by title: the review's is the only one when the words are given. */
  const opened = [];
  /** Whether the review is told to keep the model's people, which it otherwise starts on pseudonymising (K33): then the file that goes is the model's own. */
  let keep = true;
  const ctx = {
    ui: { button: basic.button, toast: overlays.toast, dialog: { open: async (o) => {
      opened.push(o.title);
      if (keep && o.body && o.body.querySelectorAll) { document.body.append(o.body); for (const sel of o.body.querySelectorAll('[data-review-ifc]')) { /** @type {any} */ (sel).value = 'keep'; sel.dispatchEvent(new Event('change')); } o.body.remove(); }
      return true;
    } } },
    shell: { log() {} },
    services: { exporter: D.require('io/export'), workspace },
    store: { get: () => ({ datasets: [] }) },
  };
  /** The card's repository and the token, as Dela's GitHub card keeps them; what was there is put back in the cleanup. */
  async function ready(token = 'good') {
    if (!saved) saved = { config: await workspace.githubConfig(), token: secrets.get(proposing.GITHUB_KEY) };
    await workspace.setGithubConfig({ repo: 'test/data', branch: 'main', path: 'dataspatium' });
    secrets.set(proposing.GITHUB_KEY, token ? { token } : {});
  }
  const realApply = bridge.runIfcApply;
  let table = null;
  /** A model imported from the corpus' base that became `oursKey` by a step after it (the wheel stubbed), as in ifc-merge.test.js. */
  async function modelOf(oursKey, name) {
    const ds = await importer.run(new File([file('base')], 'model.ifc', { type: 'application/x-step' }), { format: 'model' }, null, name);
    created.push(ds.id);
    if (!table) { table = await datasets.create({ name: 'Namn till GitHub', columns: [{ name: 'guid', type: 'text' }, { name: 'namn', type: 'text' }], rows: [['1MergeCorpusGuid000008', 'Wall 1']] }); created.push(table.id); }
    await wait(5);
    bridge.runIfcApply = async () => ({ bytes: enc.encode(file(oursKey)), info: { changed: 1, rows: 1, file: 'model.ifc' }, log: [] });
    try { await recipes.apply(ds.id, 'ifc_apply_table', { table: table.id, key: 'guid' }); } finally { bridge.runIfcApply = realApply; }
    await datasets.save(ds.id);
    return datasets.get(ds.id);
  }
  /** The panel for a model against the fake GitHub, at a fixed time so that the branch's name is known. */
  function panelFor(meta, gh) {
    const panel = proposing.create(ctx, { dataset: () => meta, config: () => ({ repo: 'test/data', branch: 'main', path: 'dataspatium' }), fetch: gh.fetch, now: NOW });
    document.body.appendChild(panel.el);
    panels.push(panel);
    return panel;
  }
  /** A model whose base is the corpus' base on main, and main since moved on to `theirsKey`. */
  async function onStaleBase(c, name, floor) {
    const meta = await modelOf(c.oursFile, name);
    if (floor) await model.raiseMaxId(meta.id, floor);
    const gh = fake();
    const path = `dataspatium/datasets/${meta.id}.ifc`;
    await gh.commitTo('main', { [path]: file(c.baseFile) }, 'Basen');
    const blob = await github.blobSha(enc.encode(file(c.baseFile)));
    await datasets.updateMeta(meta.id, { source: Object.assign({}, meta.source || {}, { github: { repo: 'test/data', branch: 'main', path, blob } }) });
    await gh.commitTo('main', { [path]: file(c.theirsFile) }, 'Någon annans ändring');
    return { meta: await datasets.get(meta.id), gh, path, blob };
  }
  const sends = (gh) => gh.calls.filter((c) => /^(POST|PATCH|PUT) /.test(c));
  const fileOf = async (id) => dec.decode((await model.original(id)).bytes);

  test('github propose: the model goes after the review as one commit on a new branch from the base branch\'s head and a pull request, once more when the base branch moves', async (assert) => {
    await ready();
    const c = corpus.cases['01-add-wall-each-side'];
    const meta = await modelOf(c.oursFile, 'Väggar på GitHub');
    let moved = 0;
    // Someone pushes to main while the commit is made: the proposal is made again on the new head.
    const gh = fake({ onCommit: async (f) => { if (!moved++) await f.commitTo('main', { 'docs/annat.md': 'Något annat\n' }, 'Någon annan'); } });
    const before = gh.refs.get('main');
    const panel = panelFor(meta, gh);
    const reviewer = D.require('ui/share/review');
    const realReview = reviewer.review;
    let reviewedAt = -1;
    reviewer.review = (...args) => { reviewedAt = gh.calls.length; return realReview(...args); };
    // Python not running, as on most pages: the review is told to keep the corpus' person and organisation (it would
    // pseudonymise them, the test of persons below), so that the file that goes is the model's own.
    const state = bridge.state; bridge.state = 'idle';
    try { await panel.propose(WORDS); } finally { reviewer.review = realReview; bridge.state = state; }
    const s = panel.state(meta.id);
    assert.equal(s.error, '', 'no error');
    assert.equal(reviewedAt, 0, 'the review before anything was asked of GitHub');
    const branch = 'dataspatium/vaggar-pa-github-20261129-123456';
    assert.equal(proposing.branchName(meta.name, NOW()), branch);
    assert.ok(gh.refs.has(branch), 'the new branch: ' + Array.from(gh.refs.keys()).join(', '));
    const tip = gh.commits.get(gh.refs.get(branch));
    assert.ok(gh.refs.get('main') !== before, 'main moved meanwhile');
    assert.deepEqual(tip.parents, [gh.refs.get('main')], 'one commit on the head main moved to');
    assert.equal(gh.calls.filter((x) => x === 'POST /repos/test/data/git/commits').length, 2, 'made once more');
    assert.equal(tip.message, WORDS.message, 'the person\'s message');
    const path = `dataspatium/datasets/${meta.id}.ifc`;
    assert.equal(gh.fileOn(branch, path), file(c.oursFile), 'the model\'s file, named as the workspace names the dataset');
    assert.equal(gh.fileOn(branch, 'docs/annat.md'), 'Något annat\n', 'what came to main is on the branch');
    assert.equal(gh.fileOn('main', path), null, 'main itself is not written');
    assert.deepEqual(gh.pulls, [{ number: 1, title: WORDS.title, body: WORDS.description, head: branch, base: 'main' }], 'the pull request');
    assert.deepEqual(Array.from(gh.hosts), ['api.github.com'], 'only the API was asked');
    const link = panel.el.querySelector('[data-github-pr="1"]');
    assert.ok(link && link.getAttribute('href') === 'https://github.com/test/data/pull/1' && link.getAttribute('rel') === 'noopener noreferrer' && link.getAttribute('target') === '_blank', 'the link to the pull request');
    assert.ok(panel.el.querySelector('[data-github-propose-done]').textContent.includes(t('github.propose.done', { number: '1', base: 'main', branch })));
    const own = (await datasets.get(meta.id)).source.github;
    assert.deepEqual([own.repo, own.branch, own.path, own.blob, own.pushed, own.proposal.number, own.proposal.branch], ['test/data', 'main', path, null, await github.blobSha(enc.encode(file(c.oursFile))), 1, branch], 'the dataset remembers it');
    assert.ok((await datasets.log(meta.id)).some((e) => e.action === 'shared' && e.details && e.details.name === t('github.propose.log', { number: '1', repo: 'test/data' })), 'the share in the history');
    return 'ok';
  }, 60000);

  test('github propose: back from the review the words are as they were written, and nothing goes (D4)', async (assert) => {
    await ready(); const meta = await modelOf(corpus.cases['01-add-wall-each-side'].oursFile, 'Tillbaka till orden'); const gh = fake(); const panel = panelFor(meta, gh); const open = ctx.ui.dialog.open; const seen = /** @type {any[]} */ ([]);
    ctx.ui.dialog.open = async (/** @type {any} */ o) => {
      if (o.title !== t('github.propose.dialog.title')) { const back = o.actions.some((/** @type {any} */ a) => a.value === 'back'); seen.push(back); return seen.length < 3 ? 'back' : false; }
      document.body.append(o.body); try { const title = o.body.querySelector('[data-github-propose-title]'); seen.push(title.value); title.value = 'Väggen mot gården'; return true; } finally { o.body.remove(); }
    };
    try { await panel.propose(); } finally { ctx.ui.dialog.open = open; }
    assert.equal(panel.state(meta.id).error, ''); assert.deepEqual(seen.slice(1), [true, 'Väggen mot gården', true]); assert.ok(seen[0] !== 'Väggen mot gården'); assert.equal(sends(gh).length, 0);
    return 'ok';
  }, 60000);

  test('github propose: a base branch whose file changed since the model\'s base is merged first, the model takes the merge, and the merge is what goes', async (assert) => {
    await ready();
    const c = corpus.cases['22-id-floor'];
    const { meta, gh, path } = await onStaleBase(c, 'Sammanfogas på GitHub', 500);
    const theirs = await github.blobSha(enc.encode(file(c.theirsFile)));
    const panel = panelFor(meta, gh);
    // Python not running: the review keeps the corpus' person, so that the merged file is what goes (see above).
    const state = bridge.state; bridge.state = 'idle';
    try { await panel.propose(WORDS); } finally { bridge.state = state; }
    const s = panel.state(meta.id);
    assert.equal(s.error, '', 'no error');
    const branch = proposing.branchName(meta.name, NOW());
    assert.equal(gh.fileOn(branch, path), expected(c.expectedFile), 'the merged file went, renumbered above the model\'s maxId');
    assert.deepEqual(gh.commits.get(gh.refs.get(branch)).parents, [gh.refs.get('main')], 'on main as it is');
    assert.equal(await fileOf(meta.id), expected(c.expectedFile), 'the model is the merged one');
    const own = (await datasets.get(meta.id)).source.github;
    assert.equal(own.blob, theirs, 'its base is now main\'s file');
    assert.equal(own.pushed, await github.blobSha(enc.encode(expected(c.expectedFile))));
    const box = panel.el.querySelector('[data-github-merge="clean"] [data-cde-merge="clean"]');
    assert.ok(box && box.textContent.includes(t('github.merge.done', { branch: 'main' })), 'told in the card, in the list Till CDE shows: ' + (box && box.textContent));
    assert.equal(box.querySelector('[data-cde-merge-renumbered]').getAttribute('data-cde-merge-renumbered'), '10');
    const entry = (await datasets.log(meta.id)).find((e) => e.action === 'refresh' && e.details && e.details.op === 'ifc_stored');
    assert.ok(entry && entry.details.description === t('github.merge.log', { branch: 'main', commit: gh.commits.get(gh.refs.get(branch)).parents[0].slice(0, 7) }), 'the merge in the history, undoable');
    assert.equal(gh.pulls.length, 1);
    return 'ok';
  }, 60000);

  test('github propose: a conflict with the base branch is listed as in Till CDE, and nothing goes', async (assert) => {
    await ready();
    const c = corpus.cases['05-same-attribute-conflict'];
    const { meta, gh, blob } = await onStaleBase(c, 'Krock på GitHub');
    const sentBefore = sends(gh).length;
    const panel = panelFor(meta, gh);
    await panel.propose(WORDS);
    const s = panel.state(meta.id);
    assert.equal(s.error, '', 'no error');
    assert.equal(sends(gh).length, sentBefore, 'nothing sent: ' + sends(gh).join(', '));
    assert.deepEqual(gh.pulls, [], 'no pull request');
    assert.ok(!Array.from(gh.refs.keys()).some((r) => r.startsWith('dataspatium/')), 'no branch');
    const box = panel.el.querySelector('[data-github-merge="conflicts"] [data-cde-merge="conflicts"]');
    assert.ok(box && box.getAttribute('data-cde-merge-conflicts') === '1', 'the conflict in the card');
    assert.equal(box.querySelector('h4').textContent, t('github.merge.conflict.title', { n: '1', branch: 'main' }));
    const line = box.querySelector('[data-cde-merge-conflict="0"]');
    assert.ok(line.getAttribute('data-kind') === 'attribute' && line.textContent.includes('Wall 3 north') && !line.textContent.includes('1MergeCorpusGuid000010.Name') && !!line.querySelector('[data-tip="1MergeCorpusGuid000010.Name"]') && line.textContent.includes('Wall 3 north (') && line.textContent.includes('Wall 3 south ('), line.textContent);
    assert.ok(box.textContent.includes(t('github.merge.conflict.hint', { branch: 'main' })), 'what to do');
    assert.equal(await fileOf(meta.id), file(c.oursFile), 'the model unchanged');
    assert.equal((await datasets.get(meta.id)).source.github.blob, blob, 'on its base still');
    // A side chosen, the proposal goes on the branch's file and tells the choice (P-3083).
    const pick = /** @type {any} */ (box.querySelector('[data-cde-merge-pick]')); pick.value = 'theirs'; pick.dispatchEvent(new Event('change', { bubbles: true }));
    /** @type {any} */ (box.querySelector('[data-cde-merge-apply]')).click();
    for (let i = 0; i < 800 && !(gh.pulls.length && !s.busy) && !s.error; i++) await new Promise((r) => setTimeout(r, 25));
    assert.equal(s.error, ''); assert.equal(gh.pulls.length, 1, 'the pull request'); const said = t('cde.merge.said', { side: t('github.merge.side.theirs', { branch: 'main' }) });
    assert.ok(gh.pulls[0].body.startsWith(WORDS.description) && gh.pulls[0].body.includes(said), 'the choice in its description: ' + gh.pulls[0].body);
    assert.ok((await fileOf(meta.id)).includes("'Wall 3 south'") && (await datasets.get(meta.id)).versions.length === 1, 'the branch\'s name in the model, and the one given up kept in a version'); assert.equal((await datasets.get(meta.id)).source.github.chose, undefined, 'told once');
    return 'ok';
  }, 60000);

  test('github propose: bytes that would be lost stop the proposal with Choose encoding, and the encoding named merges again and goes', async (assert) => {
    await ready();
    const c = corpus.cases['01-add-wall-each-side'];
    const raw = (text) => Uint8Array.from(text, (ch) => ch.charCodeAt(0));
    const meta = await modelOf(c.oursFile, 'Kodning på GitHub');
    const gh = fake();
    const path = `dataspatium/datasets/${meta.id}.ifc`;
    await gh.commitTo('main', { [path]: file(c.baseFile) }, 'Basen');
    await datasets.updateMeta(meta.id, { source: Object.assign({}, meta.source || {}, { github: { repo: 'test/data', branch: 'main', path, blob: await github.blobSha(enc.encode(file(c.baseFile))) } }) });
    await gh.commitTo('main', { [path]: raw(file('base').replace("'Wall 2'", "'V\u00e4ggen \u00e4r p\u00e5 \u00f6n f\u00f6r \u00e4lgen och r\u00f6kg\u00e5ngen\u0081'")) }, 'I Windows-1252');
    const panel = panelFor(await datasets.get(meta.id), gh);
    const asked = [];
    const open = ctx.ui.dialog.open;
    ctx.ui.dialog.open = async (o) => { if (o.body && o.body.matches && o.body.matches('[data-cde-merge-loss]')) { asked.push(o.body.textContent); return 'choose'; } return open(o); };
    try {
      await panel.propose(WORDS);
      assert.equal(panel.state(meta.id).error, '', 'no error');
      assert.ok(asked.length === 1 && asked[0].includes(t('cde.merge.lost.side', { n: '1', side: t('github.merge.side.theirs', { branch: 'main' }), encoding: 'windows-1252' })), 'asked first: ' + asked[0]);
      assert.deepEqual(gh.pulls, [], 'no pull request');
      assert.equal(await fileOf(meta.id), file(c.oursFile), 'the model unchanged');
      const held = panel.el.querySelector('[data-github-merge="held"] [data-cde-merge="held"]');
      const choice = /** @type {any} */ (held && held.querySelector('[data-cde-merge-encoding-choice="theirs"]'));
      assert.ok(choice, 'the choice in the card');
      choice.value = 'iso-8859-2'; choice.dispatchEvent(new Event('change'));
      held.querySelector('[data-cde-merge-again]').click();
      await waitFor(() => gh.pulls.length === 1 && !panel.state(meta.id).busy, 30000, 'the pull request after merging again');
      assert.equal(asked.length, 1, 'not asked again');
      assert.ok(gh.fileOn(proposing.branchName(meta.name, NOW()), path).includes("'V\\X2\\00E4\\X0\\ggen "), 'merged');
      assert.ok(gh.fileOn(proposing.branchName(meta.name, NOW()), path).includes("\\X2\\0081\\X0\\'"), 'as ISO 8859-2, its 0x81 kept');
    } finally { ctx.ui.dialog.open = open; }
    return 'ok';
  }, 60000);

  test('github propose: the review\'s choices are applied to the copy that goes, and the model stays as it was', async (assert) => {
    await ready();
    const meta = await importer.run(fixtures.ifcFile({ persons: true, name: 'personhus.ifc' }), { format: 'model' }, null, 'Personhuset på GitHub');
    created.push(meta.id);
    const original = fixtures.ifcText({ persons: true, name: 'personhus.ifc' });
    const cleaned = original.replace(/bo\.berg@example\.se|19121212-1212/g, '[***]').replace("'AA1','Andersson','Anna'", "'k0d','k0d',$");
    const state = bridge.state; const scrub = bridge.runIfcScrub;
    const calls = [];
    bridge.runIfcScrub = async (bytes, options) => { calls.push(options); return { bytes: enc.encode(cleaned), info: {}, log: [] }; };
    try {
      // With Python running the review starts on pseudonymise and remove, and the dialog's yes keeps those choices.
      bridge.state = 'ready';
      const gh = fake();
      const panel = panelFor(meta, gh);
      opened.length = 0; keep = false;
      await panel.propose(WORDS);
      assert.equal(panel.state(meta.id).error, '', 'no error');
      assert.deepEqual(opened, [t('review.title')], 'the review was asked');
      assert.equal(calls.length, 1, 'the copy was cleaned through the wheel');
      assert.equal(calls[0].persons, 'hash', 'the people pseudonymised');
      const sent = gh.fileOn(proposing.branchName(meta.name, NOW()), `dataspatium/datasets/${meta.id}.ifc`);
      assert.equal(sent, cleaned, 'the cleaned copy went');
      assert.ok(!sent.includes('bo.berg@example.se'), 'without the address');
      const mine = await fileOf(meta.id);
      assert.ok(mine.includes('bo.berg@example.se') && mine.includes("'AA1','Andersson','Anna'"), 'the model is untouched');
      assert.equal(gh.pulls.length, 1);
    } finally { keep = true; bridge.state = state; bridge.runIfcScrub = scrub; }
    return 'ok';
  }, 60000);

  test('github propose: a model fetched from a GitHub address remembers its repository, branch, path and base, and its proposal goes to that file, merged against what was fetched', async (assert) => {
    const urlImport = D.require('io/url-import');
    const sha = 'a'.repeat(40);
    assert.deepEqual(urlImport.githubOf('https://raw.githubusercontent.com/test/data/main/modeller/hus%20A.ifc'), { repo: 'test/data', branch: 'main', commit: null, path: 'modeller/hus A.ifc' }, 'a raw address');
    assert.deepEqual(urlImport.githubOf('https://raw.githubusercontent.com/test/data/refs/heads/dev/hus.ifc'), { repo: 'test/data', branch: 'dev', commit: null, path: 'hus.ifc' }, 'with refs/heads');
    assert.deepEqual(urlImport.githubOf(`https://github.com/test/data/blob/${sha}/a/b.ifc?plain=1`), { repo: 'test/data', branch: null, commit: sha, path: 'a/b.ifc' }, 'a file\'s page at a commit');
    for (const no of ['https://github.com/test/data', 'https://github.com/test/data/tree/main/a', 'http://raw.githubusercontent.com/test/data/main/a.ifc', 'https://example.org/test/data/main/a.ifc', 'https://raw.githubusercontent.com/test/data/main']) {
      assert.equal(urlImport.githubOf(no), null, 'not a file on GitHub: ' + no);
    }
    assert.equal(urlImport.rawUrl('https://github.com/test/data/blob/main/modeller/hus%20A.ifc'), 'https://raw.githubusercontent.com/test/data/main/modeller/hus%20A.ifc', 'a page is fetched from its raw address');
    assert.equal(urlImport.rawUrl(' https://example.org/a.csv '), 'https://example.org/a.csv', 'any other address as it is');
    await ready();
    const c = corpus.cases['22-id-floor'];
    const meta = await modelOf(c.oursFile, 'Hämtad från GitHub');
    await model.raiseMaxId(meta.id, 500);
    const gh = fake();
    const path = 'modeller/hus A.ifc';
    await gh.commitTo('main', { [path]: file(c.baseFile) }, 'Basen');
    // What Inhämta remembers of a file fetched from the address (ui/modes/inhamta rememberAddress), then main moves on.
    const url = 'https://raw.githubusercontent.com/test/data/main/modeller/hus%20A.ifc';
    const add = await urlImport.sourceOf(url, enc.encode(file(c.baseFile)));
    assert.equal(add.url, url);
    assert.equal(add.github.blob, await github.blobSha(enc.encode(file(c.baseFile))), 'the base is the fetched file\'s blob');
    await datasets.updateMeta(meta.id, { source: Object.assign({}, meta.source || {}, add) });
    await gh.commitTo('main', { [path]: file(c.theirsFile) }, 'Någon annans ändring');
    const panel = panelFor(await datasets.get(meta.id), gh);
    const state = bridge.state; bridge.state = 'idle';
    try { await panel.propose(WORDS); } finally { bridge.state = state; }
    assert.equal(panel.state(meta.id).error, '', 'no error');
    const branch = proposing.branchName(meta.name, NOW());
    assert.equal(gh.fileOn(branch, path), expected(c.expectedFile), 'the same file, merged with main against the fetched base');
    assert.equal(gh.fileOn(branch, `dataspatium/datasets/${meta.id}.ifc`), null, 'not a new file under the card\'s folder');
    const after = (await datasets.get(meta.id)).source;
    assert.ok(after.url === url && after.github.path === path && after.github.proposal.number === 1, 'the address and the proposal remembered');
    return 'ok';
  }, 60000);

  test('github propose: without a token, with one that may not open pull requests, and with the branch there already, the person is told', async (assert) => {
    const c = corpus.cases['01-add-wall-each-side'];
    const meta = await modelOf(c.oursFile, 'Fel på GitHub');
    const gh = fake();
    await ready('');
    const panel = panelFor(meta, gh);
    assert.ok(panel.el.querySelector('[data-github-propose-token]'), 'the card says the token is missing');
    await panel.propose(WORDS);
    assert.equal(panel.state(meta.id).error, t('github.err.notoken'), 'no token');
    assert.equal(panel.el.querySelector('[data-github-propose-error]').textContent, t('github.err.notoken'));
    assert.deepEqual(gh.calls, [], 'nothing asked of GitHub');
    await ready('bad');
    await panel.propose(WORDS);
    assert.equal(panel.state(meta.id).error, t('github.err.token'), 'a token GitHub does not take');
    await ready();
    assert.ok(!panel.el.querySelector('[data-github-propose-token]'), 'the note goes with the token');
    gh.setForbidPulls(true);
    await panel.propose(WORDS);
    assert.equal(panel.state(meta.id).error, t('github.err.forbidden.pulls'), 'no permission for pull requests');
    gh.setForbidPulls(false);
    const branch = proposing.branchName(meta.name, NOW());
    assert.ok(gh.refs.has(branch), 'the branch was made before GitHub refused');
    await panel.propose(WORDS);
    assert.equal(panel.state(meta.id).error, t('github.err.branch.exists', { branch }), 'a branch of that name is there');
    assert.deepEqual(gh.pulls, []);
    return 'ok';
  }, 60000);

  test('github propose: Dela\'s GitHub tab offers the proposal for a model, and not for a table', async (assert) => {
    const meta = await modelOf(corpus.cases['01-add-wall-each-side'].oursFile, 'Modell i Dela');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    try {
      shell.ctx.store.set({ selectedId: meta.id });
      shell.activate('dela');
      const tab = await waitFor(() => D.require('tests/person').shareWay(root, 'github'), 5000, 'the GitHub tab');
      /** @type {HTMLElement} */ (tab).click();
      const button = await waitFor(() => root.querySelector('.dm-center [data-github-propose]'), 5000, 'Föreslå på GitHub');
      assert.equal(button.getAttribute('label'), t('github.propose'));
      assert.ok(root.querySelector('.dm-center [data-github-propose-card]').textContent.includes(t('github.propose.title')));
      shell.ctx.store.set({ selectedId: table.id });
      await waitFor(() => root.querySelector('.dm-center dm-input') && !root.querySelector('.dm-center [data-github-propose]'), 5000, 'no proposal for a table');
      assert.ok(true);
    } finally {
      shell.activate('hantera');
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
    return 'ok';
  }, 60000);

  test('GitHub card: a missing repository or key is told before anything is asked', async (assert) => {
    await ready('');
    const card = D.require('ui/share/github');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    let made = /** @type {any} */ (null);
    const says = [];
    const toast = shell.ctx.ui.toast; const real = toast.show; const realFetch = workspace.fetchFromGitHub;
    try {
      toast.show = (text) => { says.push(text); };
      const press = (key) => { const b = Array.from(made.el.querySelectorAll('dm-button')).find((x) => x.getAttribute('label') === t(key)); /** @type {HTMLElement} */ (b.querySelector('button')).click(); };
      made = await card.create(shell.ctx); root.append(made.el);
      press('github.push');
      await waitFor(() => says.includes(t('github.err.notoken')), 3000, 'the missing key');
      made.destroy(); made.el.remove();
      await workspace.setGithubConfig({ repo: '', branch: 'main', path: '' });
      made = await card.create(shell.ctx); root.append(made.el);
      press('github.pull');
      await waitFor(() => says.includes(t('github.err.repo')), 3000, 'the missing repository');
      await wait(100);
      assert.ok(!document.querySelector('dialog[open]'), 'no question has been asked');
      // The internet refused: said in the card with the way on beside it, which does the same again; the inspector follows the fields (J152).
      made.destroy(); made.el.remove(); await workspace.setGithubConfig({ repo: 'a/b', branch: 'main', path: '' }); secrets.set(proposing.GITHUB_KEY, { token: 'good' });
      let saved2 = 0; let asked = 0; const { ConsentError } = D.require('platform/consent');
      workspace.fetchFromGitHub = async () => { asked++; if (asked === 1) throw new ConsentError('github'); throw new Error('något annat'); };
      made = await card.create(shell.ctx, { onConfig: () => { saved2++; } }); root.append(made.el); press('github.pull');
      const way = await waitFor(() => made.el.querySelector('[data-consent-way="github"]'), 3000, 'the way on'); assert.ok(made.el.textContent.includes(t('consent.denied', { purpose: t('consent.purpose.github') })));
      way.querySelector('button').click(); await waitFor(() => says.includes('något annat'), 3000, 'done again'); assert.equal(asked, 2); assert.ok(!made.el.querySelector('[data-consent-way]'), 'gone with the refusal');
      const repo = made.el.querySelector('dm-input'); repo.value = 'c/d'; repo.dispatchEvent(new Event('change')); await waitFor(() => saved2 === 1, 3000, 'told that it is saved'); assert.equal((await workspace.githubConfig()).repo, 'c/d');
      shell.store.set({ delaTab: 'github' }); shell.activate('dela'); const own = await waitFor(() => { const el = root.querySelector('.dm-center dm-input'); return el && el.value === 'c/d' ? el : null; }, 10000, 'the card in Dela');
      // With a repository and a key one line says what holds, and Ändra brings the fields; the inspector has only what was last sent and fetched (D5).
      const line = () => root.querySelector('.dm-center [data-github-line]'); assert.ok(!line().hidden && line().textContent.startsWith('c/d · main'), line().textContent); line().querySelector('[data-github-edit] button').click(); assert.ok(line().hidden && own.getClientRects().length, 'the fields');
      own.value = 'e/f'; own.dispatchEvent(new Event('change')); await waitFor(async () => (await workspace.githubConfig()).repo === 'e/f', 5000, 'the repository saved'); await wait(200); assert.ok(!/e\/f|c\/d/.test(root.querySelector('.dm-right').textContent || ''), 'not said twice');
      shell.store.set({ delaTab: 'package' }); await shell.activate('hantera'); shell.store.set({ delaTab: 'github' }); await shell.activate('dela'); await waitFor(() => line() && !line().hidden && line().textContent.startsWith('e/f · main'), 5000, 'the line has the repository');
    } finally { workspace.fetchFromGitHub = realFetch; toast.show = real; if (made) { made.destroy(); made.el.remove(); } history.replaceState(null, '', location.pathname + location.search); root.remove(); }
    return 'ok';
  }, 30000);

  test('github propose: cleanup', async () => {
    for (const p of panels) { p.destroy(); p.el.remove(); }
    bridge.runIfcApply = realApply;
    for (const id of created) await datasets.remove(id).catch(() => {});
    if (saved) {
      await workspace.setGithubConfig(saved.config);
      if (saved.token) secrets.set(proposing.GITHUB_KEY, saved.token); else await secrets.forget(proposing.GITHUB_KEY);
    }
    return 'ok';
  });
})();
