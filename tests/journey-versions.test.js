// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The version history through the interface with two people (P-32; tests/person, tests/fixtures/version-server): A publishes a house in
 * Dela, B fetches it in Hantera, each changes a wall of their own and sends, and the server merges; then both rename the same wall, the
 * second is refused, chooses and sends again; the history is read in Jämför versioner, an older version becomes the latest again, and
 * both take it, B after being told that someone got there first. The renaming goes through the form when Python runs (?python=1), and
 * straight into the file otherwise, so that the rest is tried in every run.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { journey, waitFor, wait } = D.require('tests/person');
  const { t } = D.require('ui/i18n');
  const datasets = D.require('data/datasets');
  const connectors = D.require('api/connectors');
  const places = D.require('platform/storage/places');
  const model = D.require('data/model');
  const server = D.require('tests/fixtures/version-server');
  const A = 'dataspatium-asset://tests/versions-a'; const B = 'dataspatium-asset://tests/versions-b';
  const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const python = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  const x = { world: /** @type {any} */ (null), a: /** @type {any} */ (null), b: /** @type {any} */ (null), all: /** @type {any} */ (null), walls: /** @type {string[]} */ ([]), pinned: /** @type {string[]} */ ([]) };
  const { part, end } = journey('journey, versions', test);

  /** The names of a dataset's walls, by GlobalId. */
  const namesOf = async (id) => new Map((await model.rowsOf(id, "select guid, namn from data where typ = 'IfcWall'")).map((r) => [String(r.guid), String(r.namn)]));
  const versionOf = async (id) => Number((await datasets.get(id)).source.cde.versionIndex);
  /** The people in a stored version, as their rows are written. @param {number} n */
  const peopleIn = (n) => (new TextDecoder().decode(x.world.versions[n - 1].bytes).match(/#\d+\s*=\s*IFCPERSON\([^;]*;/g) || []).map((r) => r.replace(/\s+/g, '')).sort();
  /** Whose browser it is: only that person's server is there. @param {any} who */
  const turn = (who) => { connectors.list = async () => (await x.all()).filter((c) => c.id === who.connector.id); };
  /** Wait for something, answering yes to what the app asks on the way. @returns {Promise<string[]>} what it asked */
  async function through(ready, ms, label) {
    const asked = [];
    await waitFor(async () => {
      const d = Array.from(document.querySelectorAll('dialog[open]')).pop();
      const yes = d && /** @type {HTMLElement|null} */ (d.querySelector('.dm-dialog-actions [variant="primary"] button') || Array.from(d.querySelectorAll('.dm-dialog-actions button')).pop());
      if (d && yes) {
        asked.push(squash(d.textContent)); yes.click(); await wait(100);
      }
      return ready();
    }, ms, label);
    return asked;
  }
  /** A wall's name changed, in the form and approved with Python, else in the file. @param {any} p @param {any} who @param {number} n the wall @param {string} to */
  async function rename(p, who, n, to) {
    const guid = x.walls[n];
    if (!python()) {
      const text = new TextDecoder().decode((await model.original(who.id)).bytes);
      const next = text.replace(new RegExp(`('${guid.replace(/\$/g, '\\$')}'\\s*,\\s*[^,]*,\\s*)'(?:[^']|'')*'`), (_m, head) => `${head}'${to}'`);
      D.require('data/ifc-ops').hold(who.id, server.bytes(next), 'hus.ifc');
      await D.require('data/recipes').apply(who.id, 'ifc_stored', { version: await versionOf(who.id), renumbered: 0 }, { logAction: 'refresh', description: to });
    } else {
      const was = (await namesOf(who.id)).get(guid) || '';
      // Through Hantera, so that the view waited for is this model's and not the one before.
      await p.mode('hantera'); await waitFor(() => !p.root.querySelector('[data-model-frame]'), 10000, 'Bearbeta left');
      await p.open(who.id); await p.mode('rita'); // An element is changed in Rita (P-1068).
      await waitFor(() => p.root.querySelector('[data-model-frame] .dm-model-host canvas'), 60000, 'the model drawn');
      const section = await p.until('.dm-left dm-collapsible[data-pane-section="structure"]', 'Struktur');
      if (!section.details.open) section.querySelector('summary').click();
      const find = await p.until('[data-model-structure-search]', 'the search in Struktur'); find.value = was; find.dispatchEvent(new Event('input'));
      const row = () => Array.from(p.root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')).filter((r) => (r.textContent || '').includes(was)).pop();
      await waitFor(row, 15000, was + ' in Struktur');
      await p.press(() => { const r = /** @type {HTMLElement} */ (row()); return r && (r.matches('button') ? r : r.querySelector('[data-part="main"]') || r); }, was);
      // The inspector of this wall, not of the one before, whose form may stand open: its button would close it.
      await p.press(() => { const b = p.see('.dm-right [data-model-edit-element]'); return b && b.getAttribute('pressed') !== 'true' && p.root.querySelector('.dm-right').textContent.includes(was) ? b : null; }, 'Ändra', 60000);
      await p.write('[data-element-edit-field="name"]', to, 'the name', 60000);
      await p.press('[data-element-edit-add] button', 'Lägg till');
      await waitFor(() => p.see('.dm-right [data-ai-changes] li'), 10000, 'the step in Ändringar');
      await p.press(p.named(t('ai.change.preview'), '.dm-right'), t('ai.change.preview'));
      const approve = p.named(t('ai.change.approve'), '.dm-right');
      await waitFor(() => { const b = approve(); return b && !b.querySelector('button').disabled; }, 120000, 'the preview')
        .catch((err) => { throw new Error(`${err.message}; to the right: ${squash((p.root.querySelector('.dm-right') || {}).textContent).slice(0, 1200)}`); });
      await p.press(approve, t('ai.change.approve'));
    }
    await through(async () => (await namesOf(who.id)).get(guid) === to, 60000, `${to} in the model`).catch(async (err) => {
      const seen = []; for (const w of [x.a, x.b]) seen.push(Array.from((await namesOf(w.id)).values()).slice(0, 3).join(', '));
      throw new Error(`${err.message}: A has ${seen[0]}; B has ${seen[1]}; to the right: ${squash((p.root.querySelector('.dm-right') || {}).textContent).slice(0, 1500)}`);
    });
  }
  /** Dela's tab for the CDE with a dataset chosen. */
  async function dela(p, who) {
    turn(who);
    await p.mode('dela'); await p.pick(who.id);
    await p.press(() => p.all('.dm-center [role="tab"]').find((b) => squash(b.textContent) === t('dela.tabs.cde')), t('dela.tabs.cde'));
  }
  const outcome = (p) => p.see('.dm-center [data-cde-done]') || (p.see('.dm-center [data-cde-conflict-reading]') ? null : p.see('.dm-center [data-cde-conflicts]')) || p.see('.dm-center .dm-error');
  /** Where Dela stands, for a step that timed out: the server's last requests, what is asked and what the card shows. */
  const standing = (p) => `asked of the server: ${x.world.requests.slice(-6).map((r) => (r.method || 'GET') + ' ' + r.url.replace(/^.*versions-(.)/, '$1:')).join(', ')}; dialogs: ${Array.from(document.querySelectorAll('dialog[open]')).map((d) => squash(d.textContent).slice(0, 200)).join(' / ') || 'none'}; the card: ${squash((p.root.querySelector('.dm-center') || {}).textContent).slice(0, 1500)}`;
  /** The model sent as the next version, with a message. @returns {Promise<any>} what Dela says of it */
  async function send(p, who, message) {
    await dela(p, who);
    await p.write('.dm-center [data-cde-message]', message, 'the message', 20000);
    await p.press('.dm-center [data-cde-send-version]', 'Skicka som version').catch((err) => { const b = p.see('.dm-center [data-cde-send-version]'); throw new Error(`${err.message}: ${b ? b.outerHTML.slice(0, 400) : 'no button'}; ${standing(p)}`); });
    await through(() => outcome(p), 60000, 'the version sent').catch((err) => { throw new Error(`${err.message}: ${standing(p)}`); });
    return outcome(p);
  }
  /** Jämför versioner on the server's history. */
  async function history(p, who) {
    turn(who);
    await p.open(who.id);
    if (!p.see('.dm-right [data-compare-server-versions]')) {
      await waitFor(() => p.root.querySelector('[data-model-compare-toggle]'), 60000, 'Jämför versioner in the tool row');
      await p.press(() => p.root.querySelector('[data-model-compare-toggle]'), 'Jämför versioner');
    }
    await p.press('.dm-right [data-compare-server-versions]', 'the server\'s versions', 20000);
    await waitFor(() => p.see('.dm-right [data-compare-history-list]'), 20000, 'the history')
      .catch((err) => { throw new Error(`${err.message}: ${p.all('.dm-right .dm-error').map((e) => squash(e.textContent)).join(' / ') || 'no error told'}; ${squash((p.see('.dm-right [data-compare-server]') || {}).textContent).slice(0, 600)}`); });
  }

  part('A takes in the house and publishes it as a new document', async (assert, p, at) => {
    x.world = server.create({ [A]: 'anna', [B]: 'bo' }, { settles: true });
    const { opencde, families } = await D.ensure(['cde'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
    const person = async (baseUrl) => { const { connector } = await families.createConnector('opencde', { baseUrl, clientId: 'dataspatium', clientSecret: '' }); await opencde.login(connector, { popup: x.world.signIn, redirectUri: server.REDIRECT }); return { connector, id: '' }; };
    x.a = await person(A); x.b = await person(B);
    x.all = connectors.list;
    await D.ensure(['dela']).catch(() => null);
    D.require('ui/share/cde-send').setPopup(x.world.uploadPage, server.REDIRECT);
    const ds = await p.takeIn([new File([D.require('tests/fixtures/ifc').ifcText({ walls: 3 })], 'hus.ifc')]); at.made.push(ds.id);
    x.a.id = ds.id; x.walls = Array.from((await namesOf(ds.id)).keys());
    assert.ok(x.walls.length >= 3, 'three walls or more');
    await dela(p, x.a);
    await p.press('.dm-center [data-cde-send]', 'Skicka', 20000);
    await through(() => outcome(p), 60000, 'the document sent');
    assert.ok(squash(outcome(p).textContent).includes(t('cde.send.done.document', { name: 'hus.ifc', version: '1' })), 'told: ' + outcome(p).textContent);
    assert.equal(x.world.versions.length, 1, 'one version on the server');
    const { cde } = (await datasets.get(x.a.id)).source;
    assert.deepEqual([cde.documentId, cde.projectId, cde.versionIndex], [server.DOC, server.PROJECT, 1], 'A\'s model knows its document');
  }, 180000);

  part('B finds it on the server in Hantera and fetches it', async (assert, p, at) => {
    turn(x.b);
    const pin = await places.pinServer(x.b.connector); x.pinned.push(pin.id);
    await p.mode('hantera');
    const row = (key) => p.root.querySelector(`.dm-left [data-key="${CSS.escape(key)}"]`);
    const unfold = async (key) => { const r = await waitFor(() => row(key), 10000, key); const b = r.querySelector('[data-part="toggle"]'); if (b.getAttribute('aria-expanded') !== 'true') b.click(); };
    const project = `s:${pin.id}|p|${server.PROJECT}`;
    await unfold('s:' + pin.id); await unfold(project);
    await waitFor(() => row(`${project}|d|${server.DOC}`), 10000, 'the document');
    await p.press(() => row(`${project}|d|${server.DOC}`).querySelector('[data-server-fetch] button'), 'Hämta');
    const ds = await waitFor(async () => (await datasets.list()).find((d) => d.id !== x.a.id && d.source && d.source.cde && d.source.cde.connectorId === x.b.connector.id), 20000, 'the dataset');
    at.made.push(ds.id); x.b.id = ds.id;
    assert.equal(await versionOf(x.b.id), 1, 'version 1');
    assert.deepEqual(Array.from(await namesOf(x.b.id)), Array.from(await namesOf(x.a.id)), 'the same walls');
  }, 60000);

  part('each changes a wall and sends; the server merges the second, and B has both', async (assert, p) => {
    await rename(p, x.a, 0, 'North wall'); await rename(p, x.b, 1, 'South wall');
    const first = await send(p, x.a, 'The north wall named');
    assert.ok(first.matches('[data-cde-done]') && first.textContent.includes(t('cde.send.done.document', { name: 'hus.ifc', version: '2' })), 'A: ' + squash(first.textContent));
    assert.equal(await versionOf(x.a.id), 2);
    // Somebody else's version comes in while the server merges this one (P-3110): a server that keeps the parts is asked for the same completion, one that does
    // not gets the file again, and the person hears of it only when it never gets in.
    const count = (/** @type {RegExp} */ re) => x.world.requests.filter((/** @type {any} */ r) => re.test(r.url)).length; const went = () => [count(/\/part$/), count(/\/complete$/)];
    x.world.moved = 99; let from = went();
    const met = await send(p, x.b, 'The south wall named');
    assert.ok(met.matches('.dm-error') && met.textContent.includes(t('opencde.err.overtaken')), 'told to send again, without a question: ' + squash(met.textContent));
    assert.deepEqual([x.world.versions.length, await versionOf(x.b.id), 99 - x.world.moved], [2, 1, 4], 'four tries, nothing stored, and B\'s model as it was');
    assert.deepEqual(went().map((n, i) => n - from[i]), [4, 4], 'the whole file each time');
    x.world.retry = true; x.world.moved = 1; from = went();
    const second = await send(p, x.b, 'The south wall named');
    assert.ok(second.matches('[data-cde-done]') && second.textContent.includes(t('cde.send.merged', { other: '2' })), 'B is told of the merge: ' + squash(second.textContent));
    assert.equal(await versionOf(x.b.id), 3, 'the merged version is B\'s'); assert.deepEqual(went().map((n, i) => n - from[i]), [1, 2], 'the file once, and its completion twice');
    const names = await namesOf(x.b.id);
    assert.deepEqual([names.get(x.walls[0]), names.get(x.walls[1])], ['North wall', 'South wall'], 'both changes in B\'s model');
    // The review replaced the people in the first version: the next ones have the same codes in the same rows (P-879).
    if (python()) assert.ok(peopleIn(1).some((r) => /IFCPERSON\('[0-9a-f]{16}'/.test(r)), 'coded from the first version: ' + peopleIn(1).join(' '));
    for (const n of [2, 3]) assert.deepEqual(peopleIn(1).filter((r) => !peopleIn(n).includes(r)), [], `the people of the first version in version ${n}: ${peopleIn(n).join(' ')}`);
    assert.ok(new TextDecoder().decode((await model.original(x.a.id)).bytes).includes("'Testare'"), 'A\'s own model has the name');
    assert.deepEqual([x.world.versions[2].built, x.world.versions[2].merged, x.world.versions[1].message], [1, 2, 'The north wall named'], 'on version 1, with version 2, and A\'s message');
  }, 600000);

  part('both rename the same wall; A is refused, chooses their own name and sends again on the latest', async (assert, p) => {
    await rename(p, x.b, 2, 'Name of B'); await rename(p, x.a, 2, 'Name of A');
    assert.ok((await send(p, x.b, 'The third wall')).matches('[data-cde-done]'), 'B first');
    const told = await send(p, x.a, 'The third wall, by A');
    assert.ok(told.matches('[data-cde-conflicts="1"]'), 'one conflict: ' + squash(told.textContent));
    assert.ok(told.textContent.includes('Name of A') && told.textContent.includes('Name of B'), 'with both names: ' + squash(told.textContent));
    assert.equal(x.world.versions.length, 4, 'nothing stored');
    await p.choose(`.dm-center [data-cde-merge-pick="${x.walls[2]}.Name"]`, 'ours', 'mine');
    const field = p.see('.dm-center [data-cde-merge-message]'); assert.ok(field && String(field.value).startsWith('The third wall, by A\n') && String(field.value).split('\n').length === 3, 'the choice in the message to come: ' + (field && field.value));
    // A room an earlier merge left to be worked out is asked about before anything goes, also from Slå ihop med mina val (P-3061).
    await D.ensure(['dela']); const rooms = D.require('data/merge-rooms'); const real = Object.assign({}, rooms); let worked = 0; const starts = () => x.world.requests.filter((/** @type {any} */ r) => /\/upload-documents$/.test(r.url)).length;
    const asks = async () => { const d = await waitFor(() => { const at = document.querySelector('dialog[open] [data-merge-rooms-ask]'); return at && at.closest('dialog'); }, 60000, 'the question of the rooms').catch((/** @type {any} */ err) => { throw new Error(`${err.message}: ${standing(p)}`); }); return Array.from(d.querySelectorAll('.dm-dialog-actions button')); };
    rooms.ready = () => false; rooms.recompute = async (/** @type {string} */ id, /** @type {any} */ left) => { worked++; left.state = 'done'; await rooms.keepDue(id, left); };
    try {
      await rooms.keepDue(x.a.id, { state: 'due', rooms: [{ id: 1, guid: x.walls[0], name: 'Provrummet' }] }, null); const before = starts();
      await p.press('.dm-center [data-cde-merge-apply]', 'the choice made'); (await asks())[0].click();
      await waitFor(() => (p.see('.dm-center [data-cde-done]') || {}).textContent === t('mergerooms.ask.stopped'), 20000, 'told that nothing went'); assert.deepEqual([x.world.versions.length, starts() - before], [4, 0], 'nothing sent before the answer');
      assert.ok(p.see('.dm-center [data-cde-merge-rooms="due"]') && p.see('.dm-center [data-cde-merge-rooms-run]'), 'what is left stands with its button');
      assert.ok(p.see('.dm-center [data-cde-merge="clean"] [data-cde-merge-chosen="1"]'), 'the choice told');
      await p.press('.dm-center [data-cde-send-version]', 'Skicka som version'); (await asks())[1].click();
      await through(() => p.see('.dm-center [data-cde-done]') && x.world.versions.length === 5, 60000, 'sent without them'); await waitFor(() => p.see('.dm-center [data-cde-merge-rooms-run]'), 20000, 'the button after the sending too').catch((err) => { throw new Error(`${err.message}: ${standing(p)}`); });
      assert.ok(x.world.versions[4].message.includes(t('mergerooms.ask.note', { names: 'Provrummet' })), 'the version says so: ' + x.world.versions[4].message); assert.equal((await rooms.due(x.a.id)).length, 1, 'and it is still to be done');
      await p.press('.dm-center [data-cde-merge-rooms-run]', 'Räkna om'); await waitFor(async () => worked === 1 && !(await rooms.due(x.a.id)).length && !p.see('.dm-center [data-cde-merge-rooms-run]'), 20000, 'done, and the button gone');
    } finally { Object.assign(rooms, real); }
    await through(() => p.see('.dm-center [data-cde-done]') || p.see('.dm-center .dm-error'), 60000, 'sent with the choice').catch((err) => { throw new Error(`${err.message}: ${standing(p)}`); });
    const done = p.see('.dm-center [data-cde-done]');
    assert.ok(done && done.textContent.includes(t('cde.send.done.document', { name: 'hus.ifc', version: '5' })), 'version 5: ' + squash((outcome(p) || {}).textContent));
    const names = await namesOf(x.a.id);
    assert.deepEqual(x.walls.slice(0, 3).map((g) => names.get(g)), ['North wall', 'South wall', 'Name of A'], 'A has B\'s wall and their own name');
    assert.deepEqual(x.world.names(5).slice(0, 3), ['North wall', 'South wall', 'Name of A'], 'and so has the server');
    assert.equal(await versionOf(x.a.id), 5);
    // The version names the conflict it settles and tells the choice (P-3060).
    const kept = x.world.history.find((/** @type {any} */ e) => e.kind === 'conflict');
    assert.ok(x.world.versions[4].side === kept.commit && !kept.expires_at && x.world.versions[4].message.includes(t('cde.merge.said', { side: t('cde.merge.side.theirs', { latest: '4' }) })), 'the conflict is the second parent: ' + x.world.versions[4].message);
    assert.ok(!(await datasets.get(x.a.id)).source.cde.resolves, 'and let go of once sent');
    assert.deepEqual(peopleIn(1).filter((r) => !peopleIn(5).includes(r)), [], 'and the same people as the first version: ' + peopleIn(5).join(' '));
  }, 600000);

  part('A reads the history, compares with the first version and goes back to it, and takes the new version there and then', async (assert, p) => {
    await history(p, x.a);
    const items = p.all('.dm-right [data-compare-history-item]').map((e) => squash(e.textContent));
    assert.equal(items.length, 6, 'the four other versions, the upload the server merged and the one that did not merge: ' + items.join(' / '));
    assert.ok(items.some((s) => s.includes('The north wall named') && s.includes('anna')) && items.some((s) => s.includes('The south wall named') && s.includes('bo')), 'who and what: ' + items.join(' / '));
    assert.ok(items.some((s) => s.startsWith(t('compare.history.row.conflict', { n: '4' })) && s.includes(t('compare.history.how.settled', { n: '5' }))), 'the conflict is told as settled: ' + items.join(' / '));
    const own = `${t('compare.history.how.on', { n: '1' })} ${t('compare.history.how.merged', { n: '2', settled: t('compare.history.version.merged.owner', { n: 1 }) })}`; assert.ok(items.some((s) => s.includes(own)), 'the version the server merged itself, with the conflict in the owner history: ' + own + ' in ' + items.join(' / '));
    await p.press(() => p.all('.dm-right [data-compare-history-item]').pop(), 'version 1');
    const changed = await p.until('.dm-right [data-compare-changed]', 'the difference', 20000);
    for (const name of ['North wall', 'South wall', 'Name of A']) assert.ok(changed.textContent.includes(name), name + ' among the changes: ' + squash(changed.textContent));
    assert.deepEqual(x.world.sides.pop(), ['5', '1'], 'the server compared 5 with 1');
    // The question comes a moment after the press, when the sign-in is seen to: an error that stood there before is no answer to it.
    const errors = () => p.all('.dm-right .dm-error').map((e) => squash(e.textContent)); const before = errors();
    await p.press('.dm-right [data-compare-revert="1"]', 'Gå tillbaka');
    const asked = await through(() => p.see('.dm-right [data-compare-reverted="6"]') || errors().some((e) => !before.includes(e)), 20000, 'gone back');
    assert.ok(asked.length === 1 && asked[0].includes(t('compare.revert.confirm', { n: '1', base: '5' })), `asked first: ${asked.join(' / ')}; errors before: ${before.join(' / ')}, and after: ${errors().join(' / ')}`);
    assert.equal((await namesOf(x.a.id)).get(x.walls[0]), 'North wall', 'the model here as before');
    await p.press('.dm-right [data-compare-adopt="6"]', 'Uppdatera till version 6');
    await through(async () => (await versionOf(x.a.id)) === 6, 30000, 'A at version 6');
    const names = await namesOf(x.a.id);
    assert.ok(!['North wall', 'South wall', 'Name of A'].some((n) => Array.from(names.values()).includes(n)), 'the walls as in version 1: ' + Array.from(names.values()).join(', '));
    assert.ok(new TextDecoder().decode((await model.original(x.a.id)).bytes).includes("'Testare'"), 'the server\'s version leaves A\'s model its own name');
    await waitFor(() => { const b = p.see('.dm-right [data-compare-server-load]'); return b && b.getAttribute('label') === t('compare.server.load', { n: '6' }); }, 20000, 'the panel at version 6');
  }, 180000);

  part('B, on an older version, is told that someone got there first, keeps the unsent change as a version and takes the latest', async (assert, p) => {
    await rename(p, x.b, 0, 'Unsent');
    const saved = (await datasets.listVersions(x.b.id)).length;
    await history(p, x.b);
    await p.press(() => p.all('.dm-right [data-compare-history-item]').pop(), 'version 1');
    await p.press('.dm-right [data-compare-revert="1"]', 'Gå tillbaka', 20000);
    await through(() => p.see('.dm-right [data-compare-adopt="6"]'), 20000, 'the latest offered');
    assert.ok(p.all('.dm-right .dm-error').some((e) => e.textContent.includes(t('compare.revert.conflict', { base: '4' }))), 'told why');
    assert.equal(x.world.versions.length, 6, 'nothing stored');
    await p.press('.dm-right [data-compare-adopt="6"]', 'Uppdatera till version 6');
    const asked = await through(async () => (await versionOf(x.b.id)) === 6, 30000, 'B at version 6');
    // The change made in the form is a step of the person's; the one written into the file here is none.
    if (python()) {
      assert.ok(asked.length === 1 && asked[0].includes('6'), 'asked before the unsent step is replaced: ' + asked.join(' / '));
      assert.ok((await datasets.listVersions(x.b.id)).length > saved, 'the model as it was kept as a version');
    }
    assert.deepEqual(Array.from(await namesOf(x.b.id)), Array.from(await namesOf(x.a.id)), 'A and B have the same house');
    assert.deepEqual(p.asked, [], 'nothing asked of the network');
  }, 400000);

  part('A server that stops at a room\'s surface alone gets the version merged here, with the upload that stopped as its parent, and no question (P-3110)', async (assert, p) => {
    await rename(p, x.b, 0, 'By B'); await rename(p, x.a, 1, 'By A');
    assert.ok((await send(p, x.b, 'B again')).matches('[data-cde-done]'), 'B first');
    x.world.asks = [{ key: '#2003.ConnectionGeometry', guid: null, path: null, step_id: 2003, entity: 'IfcRelSpaceBoundary1stLevel', attribute: 'ConnectionGeometry', op: 'set', base: '#1', ours: '#2', theirs: '#3', version_index: 7 }];
    const done = await send(p, x.a, 'A again');
    assert.ok(done.matches('[data-cde-done]') && !p.see('.dm-center [data-cde-conflicts]'), 'sent at the first press: ' + squash(done.textContent));
    const last = x.world.versions[7]; const kept = x.world.history.find((/** @type {any} */ e) => e.kind === 'conflict');
    assert.deepEqual([x.world.versions.length, x.world.asks, last.built, last.side, kept.expires_at], [8, null, 7, kept.commit, undefined], 'on the latest, settling the conflict');
    assert.deepEqual(x.world.names(8).slice(0, 2), ['By B', 'By A'], 'with both changes');
  }, 600000);

  test('journey, versions: the server and the sources put away', async () => {
    if (x.all) connectors.list = x.all;
    if (x.world) { D.require('ui/share/cde-send').setPopup(null); x.world.stop(); }
    for (const id of x.pinned) await places.forget(id).catch(() => {});
    for (const who of [x.a, x.b]) if (who) { await D.require('api/families/opencde').logout(who.connector).catch(() => {}); await connectors.remove(who.connector.id); }
    return 'ok';
  });
  end();
})();
