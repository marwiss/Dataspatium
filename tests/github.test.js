// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for GitHub sync (platform/storage/github-store.js through data/workspace.js) against an in-memory GitHub
 * (tests/fixtures/github-fixture.js): blobs, trees, commits and branch refs with the same rules as the REST API (blob hashes
 * as in git, fast-forward only, raw blob downloads, the contents API for the first commit of an empty repository).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('github.sync');
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const recipes = D.require('data/recipes');
  const workspace = D.require('data/workspace');
  const github = D.require('platform/storage/github');
  const t = D.require('ui/i18n').t;
  const created = [];
  let savedConfig = null;

  /** The in-memory GitHub (tests/fixtures/github-fixture.js); `empty` starts it without commits. */
  const fakeGitHub = (options = {}) => D.require('tests/fixtures/github').fake(options);

  const make = async (name, n) => {
    const meta = await datasets.create({ name, columns: [{ name: 'kommun', type: 'text', label: 'kommun' }, { name: 'folk', type: 'integer', label: 'folk' }], rows: [['Uppsala', n]] });
    created.push(meta.id);
    return meta.id;
  };

  test('github: the repository name is read from several forms and blob hashes match git', async (assert) => {
    assert.deepEqual(github.parseRepo('test/data'), { owner: 'test', repo: 'data' });
    assert.deepEqual(github.parseRepo('https://github.com/test/data.git'), { owner: 'test', repo: 'data' });
    assert.deepEqual(github.parseRepo('github.com/test/data/'), { owner: 'test', repo: 'data' });
    assert.equal(github.parseRepo('bara-ett-ord'), null);
    // `git hash-object` of "hello\n" is ce013625030ba8dba906f756967f9e9ca394464a.
    assert.equal(await github.blobSha(new TextEncoder().encode('hello\n')), 'ce013625030ba8dba906f756967f9e9ca394464a');
  });

  test('github: a push writes the workspace in one commit, skips what is unchanged and removes deleted datasets', async (assert) => {
    savedConfig = await workspace.githubConfig();
    const gh = fakeGitHub();
    await workspace.setGithubConfig({ repo: 'test/data', branch: 'main', path: 'dataspatium' });
    const a = await make('Synk A', 1);
    const b = await make('Synk B', 2);
    let res = await workspace.pushToGitHub({ token: 'good', message: 'Första', fetch: gh.fetch });
    assert.ok(res.commit && res.written >= 3, JSON.stringify(res));
    let files = gh.head();
    for (const path of ['README.md', 'dataspatium/manifest.json', `dataspatium/datasets/${a}.sqlite`, `dataspatium/datasets/${b}.sqlite`]) assert.ok(files.has(path), path + ' in the repository');
    assert.equal(gh.commits.get(gh.refs.get('main')).message, 'Första');
    assert.equal(JSON.parse(gh.fileOn('main', 'dataspatium/manifest.json')).author, '', 'no sender unless the person let the name go');
    assert.ok((await workspace.githubConfig()).lastPush, 'the time is remembered');
    // A template of one's own goes along once, and its file is the same until it is changed.
    const documents = D.require('docgen/documents'); const doc = await documents.save({ name: 'Synkmall', body: '# Synk' });
    try {
      assert.ok((await workspace.pushToGitHub({ token: 'good', fetch: gh.fetch })).commit, 'the template goes along');
      await new Promise((r) => setTimeout(r, 5)); assert.equal((await workspace.pushToGitHub({ token: 'good', fetch: gh.fetch })).commit, null, 'the same template makes no commit');
    } finally { await documents.remove(doc.id); await workspace.pushToGitHub({ token: 'good', fetch: gh.fetch }); }
    // Nothing changed: no commit (the manifest's time stamp alone does not count).
    const commits = gh.commits.size;
    res = await workspace.pushToGitHub({ token: 'good', fetch: gh.fetch });
    assert.equal(res.commit, null);
    assert.equal(gh.commits.size, commits, 'no new commit');
    // A changed dataset is written again, a removed one is removed; files outside the workspace layout stay.
    await recipes.apply(a, 'set_label', { column: 'folk', label: 'Folkmängd' });
    await datasets.save(a);
    await datasets.remove(b);
    res = await workspace.pushToGitHub({ token: 'good', fetch: gh.fetch });
    files = gh.head();
    assert.ok(res.written >= 1 && res.removed === 1, JSON.stringify(res));
    assert.ok(!files.has(`dataspatium/datasets/${b}.sqlite`), 'removed dataset');
    assert.ok(files.has('README.md'), 'other files are left alone');
    return gh.commits.size + ' commits';
  }, 60000);

  test('github: a fetch adds what is missing and replaces on request; errors say what to do', async (assert) => {
    const gh = fakeGitHub();
    const a = await make('Hämtas A', 10);
    const b = await make('Hämtas B', 20);
    await workspace.pushToGitHub({ token: 'good', fetch: gh.fetch });
    await recipes.apply(a, 'set_label', { column: 'folk', label: 'Ändrad lokalt' });
    await datasets.remove(b);
    const fetched = await workspace.fetchFromGitHub({ token: 'good', fetch: gh.fetch });
    assert.ok(fetched.existing.some((d) => d.id === a), 'A exists here');
    assert.ok(!fetched.existing.some((d) => d.id === b), 'B does not');
    const res = await workspace.restoreFromGitHub(fetched, { replaceIds: [a] });
    assert.ok(res.imported.some((m) => m.name === 'Hämtas B'), 'B is added again');
    created.push(...res.imported.map((m) => m.id));
    assert.equal(res.replaced.length, 1, 'replaced; skipped: ' + JSON.stringify(res.skipped));
    assert.equal((await datasets.columns(a))[1].label, 'folk', 'A as in the repository');
    const versions = await datasets.listVersions(a);
    assert.ok(versions.some((v) => v.label === t('bundle.replaced.version', { name: 'test/data' })), 'the local A is kept as a version');
    // Errors.
    const message = async (fn) => { try { await fn(); return ''; } catch (err) { return err.message; } };
    assert.equal(await message(() => workspace.pushToGitHub({ token: 'bad', fetch: gh.fetch })), t('github.err.token'));
    assert.equal(await message(() => workspace.pushToGitHub({ token: '', fetch: gh.fetch })), t('github.err.notoken'));
    await recipes.apply(a, 'set_label', { column: 'folk', label: 'Igen' });
    gh.setReject(true);
    assert.equal(await message(() => workspace.pushToGitHub({ token: 'good', fetch: gh.fetch })), t('github.err.behind'));
    gh.setReject(false);
    await workspace.setGithubConfig({ repo: 'test/finns-inte' });
    assert.equal(await message(() => workspace.pushToGitHub({ token: 'good', fetch: gh.fetch })), t('github.err.notfound'));
    await workspace.setGithubConfig({ repo: 'inget repo' });
    assert.equal(await message(() => workspace.pushToGitHub({ token: 'good', fetch: gh.fetch })), t('github.err.repo'));
    return 'ok';
  }, 60000);

  test('github: an empty repository gets a first commit, and a new branch starts from the default one', async (assert) => {
    const gh = fakeGitHub({ empty: true });
    await workspace.setGithubConfig({ repo: 'test/data', branch: 'main', path: 'dataspatium' });
    const res = await workspace.pushToGitHub({ token: 'good', fetch: gh.fetch });
    assert.ok(res.commit, 'pushed');
    assert.ok(gh.head().has('README.md') && gh.head().has('dataspatium/manifest.json'), Array.from(gh.head().keys()).join(', '));
    await workspace.setGithubConfig({ branch: 'arbete' });
    await workspace.pushToGitHub({ token: 'good', message: 'Egen gren', fetch: gh.fetch });
    assert.ok(gh.refs.has('arbete'), 'the branch is made');
    assert.ok(gh.calls.includes('PUT /repos/test/data/contents/README.md'), 'the contents API made the first commit');
    return gh.refs.size + ' branches';
  }, 60000);

  test('github: with a repository and a key the settings are one line over the two buttons, and Ändra brings the fields back (D5)', async (assert) => {
    const person = D.require('tests/person'); const secrets = D.require('api/secrets'); const KEY = 'workspace.github'; const was = secrets.get(KEY); const config = await workspace.githubConfig(); const p = await person.start();
    try {
      secrets.set(KEY, {}); await workspace.setGithubConfig({ repo: 'konto/repo', branch: 'main', path: '' });
      await p.shell.activate('dela'); p.shell.store.set({ delaTab: 'github' }); p.shell.redrawMode();
      const at = (/** @type {string} */ sel) => p.root.querySelector('.dm-center ' + sel); const field = () => Array.from(p.root.querySelectorAll('.dm-center dm-input')).find((/** @type {any} */ x) => x.getAttribute('label') === t('github.repo') || x.label === t('github.repo'));
      const line = await person.waitFor(() => at('[data-github-line]'), 20000, 'the card'); const shown = (/** @type {any} */ el) => !el.closest('[hidden]');
      assert.ok(!shown(line) && shown(field()), 'without a key everything is there to fill in');
      secrets.set(KEY, { token: 'x' }); assert.ok(shown(at('[data-github-line]')) && !shown(field()), 'one line when the key is there'); assert.ok(at('[data-github-line]').textContent.includes('konto/repo · main · ' + t('github.key.there')), at('[data-github-line]').textContent);
      at('[data-github-edit] button').click(); assert.ok(!shown(at('[data-github-line]')) && shown(field()), 'the fields again');
      p.shell.redrawMode(); await person.waitFor(() => at('[data-github-line]') && shown(at('[data-github-line]')), 10000, 'one line when it is drawn anew');
      secrets.set(KEY, {}); assert.ok(shown(field()), 'a key that is gone is asked for');
      const right = p.root.querySelector('.dm-right').textContent; assert.ok(right.includes(t('github.last.push.label')) && right.includes(t('github.last.pull.label')) && !right.includes(t('github.branch')), 'the inspector has the times alone: ' + right);
    } finally { await p.leave(); await workspace.setGithubConfig(config); if (was) secrets.set(KEY, was); else await secrets.forget(KEY); }
    return 'ok';
  }, 60000);

  test('github: cleanup', async (assert) => {
    for (const id of created) { try { await datasets.remove(id); } catch (_err) { /* ignore */ } }
    if (savedConfig) await workspace.setGithubConfig(savedConfig);
    assert.ok(true);
  });
})();
