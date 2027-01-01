// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A document's history on a server as versions, branches and words (P-3094, P-3060): the sender's own words in a commit's message, the
 * version each point was made on, how the branches run, and the list in Jämför versioner with the messages an older server gives one
 * at a time; the command that reads the same; and the inspector that only tells what the view is, which makes way on a turned tablet
 * (P-3096). The shapes are Dataregium's, 0.5.0 and 0.5.1.
 */
(function () {
  'use strict';
  const D = /** @type {any} */ (globalThis).Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const hex = (/** @type {number} */ n) => n.toString(16).padStart(40, '0');
  const whole = (/** @type {string} */ subject, /** @type {string} */ text, /** @type {number} */ n) => `${subject}\n\n${text ? text + '\n\n' : ''}Dataregium-Document: d-1\nDataregium-Version: ${n}`;
  const version = (/** @type {number} */ n, /** @type {any} */ o) => Object.assign({ commit: hex(n), parents: n > 1 ? [hex(n - 1)] : [], kind: 'version', versionIndex: n, baseVersionIndex: n > 1 ? n - 1 : null, mergedWith: null, resolves: false, expiresAt: null, author: 'anna', date: `2026-12-0${n}T08:00:00Z`, subject: 'Huset: version ' + n, message: '', messaged: false }, o);
  const side = (/** @type {number} */ c, /** @type {any} */ o) => Object.assign({ commit: hex(c), kind: 'upload', versionIndex: null, baseVersionIndex: null, mergedWith: null, resolves: false, expiresAt: null, date: '2026-12-05T08:00:00Z', message: '', messaged: true }, o);
  /** Newest first: 3 merged by the server from an upload on 1, 4 settling bo's conflict from 2, 5 straight on; and a conflict that waits. */
  const house = () => [
    side(103, { kind: 'conflict', parents: [hex(4)], mergedWith: 5, author: 'cia', subject: 'Huset: upload on version 4 that did not merge with version 5', expiresAt: '2099-01-01T00:00:00Z' }),
    version(5, { author: 'cia', message: whole('Huset: version 5', 'Taket är lagt.\n\nTakstolarna står på bärlinjen.', 5), messaged: true }),
    version(4, { parents: [hex(3), hex(102)], baseVersionIndex: 3, mergedWith: 3, resolves: true, author: 'bo' }),
    side(102, { kind: 'conflict', parents: [hex(2)], mergedWith: 3, author: 'bo', subject: 'Huset: upload on version 2 that did not merge with version 3', message: 'Huset: upload on version 2 that did not merge with version 3' }),
    version(3, { parents: [hex(2), hex(101)], baseVersionIndex: 1, mergedWith: 2, author: 'bo', settled: 1 }),
    side(101, { parents: [hex(1)], versionIndex: 3, author: 'bo', subject: 'Huset: upload on version 1' }),
    version(2, {}), version(1, {}),
  ];

  test('version history: the words of a message are the sender\'s, without the server\'s heading and its lines', async (assert) => {
    const h = D.require('data/version-history');
    assert.equal(h.said(whole('Huset: version 5', 'Taket.\n\nTvå rader\noch en till', 5), 'Huset: version 5'), 'Taket.\n\nTvå rader\noch en till', 'the blank lines of the sender stay');
    assert.equal(h.said(whole('Huset: version 5', '', 5), 'Huset: version 5'), '', 'nothing written');
    assert.equal(h.said('Nya dörrar\r\nrad två', 'Upload that did not merge'), 'Nya dörrar\nrad två', 'another first line is the sender\'s');
    assert.equal(h.said('Taket\n\nDataregium är servern här', ''), 'Taket\n\nDataregium är servern här', 'a last paragraph in words stays');
    assert.equal(h.words({ subject: 'Huset: version 5', message: '' }), '', 'the server\'s own heading says no more than the row');
    assert.equal(h.words({ subject: 'Nya fönster', message: '' }), 'Nya fönster');
    // As Dataregium 0.5.1 writes them: the version's name is the sender's own, and a version made of a proposal is headed by its title.
    assert.equal(h.words({ subject: 'Huset: version 1.0', message: whole('Huset: version 1.0', '', 1) }), '', 'a version named 1.0');
    const made = (/** @type {string} */ text) => ({ subject: 'Bredare dörr', message: `Bredare dörr\n\n${whole('Huset: version 6', text, 6)}\nDataregium-Proposal: p-1` });
    assert.equal(h.words(made('Kravet är 900 mm.')), 'Bredare dörr\n\nKravet är 900 mm.', 'the title and the description, without the server\'s line');
    assert.equal(h.words(made('')), 'Bredare dörr'); const set = 'Change set 0114fa19-4183-42ab-88ed-3166ab20df4c';
    assert.deepEqual([h.words(made('Kravet är 900 mm.\n\n' + set)), h.words(made(set))], ['Bredare dörr\n\nKravet är 900 mm.', 'Bredare dörr'], 'nor the number of the change set, as Dataregium up to 0.5.1 writes it');
    // The next one has it among its own lines instead; what somebody writes about a change set stays.
    const topic = (/** @type {string} */ text) => { const e = made(text); e.message += '\nDataregium-Topic: 0114fa19-4183-42ab-88ed-3166ab20df4c'; return e; };
    assert.deepEqual([h.words(topic('Kravet är 900 mm.')), h.words(topic(''))], ['Bredare dörr\n\nKravet är 900 mm.', 'Bredare dörr'], 'nor as a line of the server\'s own');
    assert.equal(h.words(topic('Change set för dörrarna')), 'Bredare dörr\n\nChange set för dörrarna');
  });

  test('version history: each point stands on the version its sender had, and the branches run from there to what they became', async (assert) => {
    const h = D.require('data/version-history'); const list = house();
    assert.deepEqual(h.told(list).map((/** @type {any} */ x) => [x.builtOn, x.into]), [[4, null], [4, null], [2, null], [2, 4], [1, null], [1, 3], [1, null], [null, null]]);
    const { lanes, rows } = h.graph(list);
    assert.equal(lanes, 3, 'one upload stands beside another\'s branch');
    assert.deepEqual(rows.map((/** @type {any} */ r) => r.lane), [1, 0, 0, 1, 0, 2, 0, 0], 'the versions on one line, the rest beside it');
    const at = (/** @type {number} */ n) => rows[list.findIndex((e) => e.kind === 'version' && e.versionIndex === n)];
    assert.deepEqual([at(4).from, at(4).to], [[1], [1]], 'the waiting conflict leaves 4, and the settled one comes in there');
    assert.deepEqual([at(2).from, at(1).from, at(1).below], [[1], [2], []], 'the merged upload leaves 1, and nothing goes on below');
    assert.deepEqual([at(4).who[1], at(4).then[1]], ['cia', 'bo'], 'each branch by its own author, also where one ends and the next begins');
    // A page that ends in the middle keeps its lines open downwards, and many branches share the outermost.
    assert.deepEqual(h.graph(list.slice(0, 2)).rows[1].below.sort(), [0, 1]);
    const many = Array.from({ length: 9 }, (_, i) => side(200 + i, { kind: 'conflict', parents: [hex(1)], author: 'bo' })).concat([version(1, {})]);
    assert.equal(h.graph(many).lanes, h.MOST_LANES + 1);
  });

  test('version history: one who does not see the points beside the versions has branches with an end, and the first version is the last on the line', async (assert) => {
    const h = D.require('data/version-history');
    // In a project of several documents the first version follows another document's commit.
    const seen = house().filter((e) => e.kind === 'version').map((e) => (e.versionIndex === 1 ? Object.assign(e, { parents: [hex(900)] }) : e));
    const { lanes, rows } = h.graph(seen, true); const at = (/** @type {number} */ n) => rows[seen.findIndex((e) => e.versionIndex === n)];
    assert.deepEqual([lanes, at(4).to, at(3).to, at(1).from, at(1).below], [2, [], [1], [1], []], 'the merge runs from the version it was made on; where the settled one began is not told');
    assert.deepEqual(h.told(seen).map((/** @type {any} */ x) => [x.builtOn, x.met]), [[4, null], [null, 3], [1, 2], [1, null], [null, null]]);
    const some = seen.filter((e) => e.versionIndex > 3); assert.deepEqual(h.graph(some, true).rows[1].below, [], 'nothing below the oldest one seen');
    // A conflict on version 2, which has version 1's file and is not listed, ends at version 1; the settled one was with 3, though 4 came between.
    const gap = [version(5, { parents: [hex(4), hex(102)], baseVersionIndex: 4, mergedWith: 4, resolves: true }), version(4, {}), side(102, { kind: 'conflict', parents: [hex(2)], baseVersionIndex: 2, mergedWith: 3, author: 'bo' }), version(3, {}), version(1, {})];
    assert.deepEqual(h.graph(gap, true).rows.map((/** @type {any} */ r) => r.below), [[0, 1], [0, 1], [0, 1], [0, 1], []]);
    assert.deepEqual([h.told(gap)[0].met, h.told(gap)[0].builtOn, h.told(gap)[2].into], [3, 2, 5]);
    // A settled version the server merged once more has the upload between itself and the conflict.
    const more = [version(5, { parents: [hex(4), hex(103)], baseVersionIndex: 3, mergedWith: 4, resolves: true }), side(103, { parents: [hex(3), hex(102)], versionIndex: 5, author: 'bo' }), version(4, {}), version(3, {}), side(102, { kind: 'conflict', parents: [hex(2)], mergedWith: 3, author: 'bo' }), version(2, {}), version(1, {})];
    assert.deepEqual([h.told(more)[0].met, h.told(more)[1].into, h.told(more)[4].into], [3, 5, 5]);
  });

  test('version history: what was made within the same second still stands with the newer above what it was built on', async (assert) => {
    const h = D.require('data/version-history'); const names = (/** @type {any[]} */ l) => l.map((e) => (e.kind === 'version' ? '' : e.kind[0]) + (e.versionIndex || e.mergedWith));
    // As Dataregium 0.5.1 gave 104 points: a conflict on version 1 brings that one in before version 2.
    const same = [side(900, { kind: 'conflict', parents: [hex(1)], baseVersionIndex: 1, mergedWith: 4, author: 'bo' }), version(4, {}), version(3, {}), version(1, {}), version(2, {})];
    assert.deepEqual(names(h.inOrder(same)), ['c4', '4', '3', '2', '1']); assert.deepEqual(h.graph(h.inOrder(same), true).rows.map((/** @type {any} */ r) => r.below.length), [1, 2, 2, 2, 0], 'and the lines hold');
    assert.deepEqual(h.inOrder(house()), house(), 'what is in order stays as it came'); assert.deepEqual(h.inOrder([]), []);
    const back = h.inOrder(house().reverse()); const at = (/** @type {string} */ c) => back.findIndex((e) => e.commit === c); assert.ok(back.length === 8 && back.every((e, i) => e.parents.every((/** @type {string} */ p) => at(p) > i)), 'whatever the order was: ' + names(back));
    // Version 3 has version 2's file and is not listed: 4 follows a commit that is not there.
    assert.deepEqual(names(h.inOrder([version(2, {}), version(4, {}), version(1, {}), side(901, { kind: 'conflict', parents: [hex(3)], baseVersionIndex: 3, mergedWith: 4 })])), ['c4', '4', '2', '1']);
    const long = Array.from({ length: 500 }, (_, i) => version(i + 1, {})); assert.deepEqual(h.inOrder(long).map((/** @type {any} */ e) => e.versionIndex), long.map((e) => e.versionIndex).reverse(), 'a whole page the wrong way round');
  });

  test('version history: the list tells how each version came in, and asks for a message only when its row is in view', async (assert) => {
    D.require('ui/components'); const { create } = await D.ensure(['bearbeta', 'cde'], () => D.require('ui/bearbeta/history-list'));
    const list = Array.from({ length: 60 }, (_, i) => version(70 - i, { commit: hex(500 + i), parents: [hex(501 + i)], date: '2026-12-01T08:00:00Z' })).concat(house());
    const asked = /** @type {number[]} */ ([]); let most = 0; let now = 0; let chosen = '';
    const make = () => create({ history: D.require('data/version-history'), entries: list, here: 5, chosen: hex(4), busy: false, keyOf: (/** @type {any} */ e) => e.commit, choose: (/** @type {string} */ k) => { chosen = k; }, expired: () => false,
      message: async (/** @type {number} */ n) => { asked.push(n); most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 20)); now--; return whole('Huset: version ' + n, 'Ändring nummer ' + n, n); } });
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:300px;z-index:9'; document.body.append(box);
    let made = make(); box.append(made.el); made.el.style.maxHeight = '320px';
    const until = async (/** @type {() => any} */ fn) => { for (let i = 0; i < 150 && !fn(); i++) await new Promise((r) => setTimeout(r, 40)); return fn(); };
    try {
      const rows = Array.from(made.el.children);
      assert.ok(await until(() => rows[0].textContent.includes('Ändring nummer 70')), 'the first message came');
      await new Promise((r) => setTimeout(r, 200));
      assert.ok(asked.length < 20 && most <= 3, `only what is in view, a few at a time: ${asked.length}, ${most}`);
      const row = (/** @type {string} */ sel, /** @type {string} */ key) => made.el.querySelector(`[data-compare-history-kind="${sel}"] [data-compare-history-item="${key}"]`);
      const how = (/** @type {any} */ el) => el.querySelector('[data-compare-history-how]').textContent;
      assert.equal(how(row('version', hex(3))), [t('compare.history.how.on', { n: '1' }), t('compare.history.how.merged', { n: '2', settled: t('compare.history.version.merged.owner', { n: 1 }) })].join(' '));
      assert.equal(how(row('version', hex(4))), [t('compare.history.how.on', { n: '2' }), t('compare.history.how.settles', { n: '3' })].join(' '));
      assert.equal(how(row('conflict', hex(102))), [t('compare.history.how.on', { n: '2' }), t('compare.history.how.settled', { n: '4' })].join(' '));
      assert.ok(how(row('conflict', hex(103))).includes('2099'), 'the one that waits, until when');
      assert.equal(how(row('version', hex(1))), t('compare.history.how.first'));
      const here = made.el.querySelector('[data-compare-history-here]');
      assert.ok(here && here.textContent.includes('Takstolarna') && !here.textContent.includes('Dataregium-') && here.textContent.includes(t('compare.history.row.here')), 'the version here is told, not chosen');
      row('version', hex(3)).scrollIntoView(); row('version', hex(3)).click();
      assert.equal(chosen, hex(3));
      assert.ok(await until(() => row('version', hex(3)).textContent.includes('Ändring nummer 3')), 'asked for once scrolled to');
      assert.equal(row('version', hex(4)).getAttribute('aria-current'), 'true');
      assert.ok(made.el.scrollWidth <= made.el.clientWidth, 'nothing wider than the panel');
      // The dots stand on the line, whatever the row's height.
      const dot = rows[0].querySelector('.dm-history-dot').getBoundingClientRect(); const line = rows[0].querySelector('.dm-history-down').getBoundingClientRect();
      assert.ok(Math.abs(dot.left + dot.width / 2 - (line.left + line.width / 2)) <= 1 && Math.abs(line.bottom - rows[1].getBoundingClientRect().top) <= 1, 'the line runs from the dot to the next row');
      // Drawn again: what has come is not asked for again.
      const before = asked.length; made.destroy(); made = make(); box.replaceChildren(made.el);
      assert.ok(made.el.children[0].textContent.includes('Ändring nummer 70'));
      made.el.style.maxHeight = '200px'; await new Promise((r) => setTimeout(r, 300)); assert.ok(asked.length === before, 'nothing again: ' + (asked.length - before));
    } finally { made.destroy(); box.remove(); }
  });

  test('version history: cde_list_versions reads the same for an AI, with the messages an older server gives apart', async (assert) => {
    const commands = await D.ensure(['ai'], () => D.require('data/commands')).catch(() => D.require('data/commands'));
    const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde')); const connectors = D.require('api/connectors');
    const connector = { id: 'cde-hist-test', name: 'Historikserver', baseUrl: 'https://cde.example.test/', family: { type: 'opencde' }, endpoints: [], auth: { type: 'none' } };
    const kept = /** @type {Record<string, any>} */ ({}); const real = connectors.list; const asked = /** @type {number[]} */ ([]); let pages = house();
    const stub = (/** @type {string} */ k, /** @type {any} */ fn) => { kept[k] = opencde[k]; opencde[k] = fn; };
    connectors.list = async (/** @type {any[]} */ ...a) => (await real.apply(connectors, a)).concat([connector]);
    stub('signedIn', () => true); stub('projects', async () => [{ project_id: 'p1', name: 'Bygglov' }]); stub('filesList', async () => [{ filename: 'hus.ifc', documentId: 'd-1', model: true }]);
    stub('history', async (/** @type {any} */ _c, /** @type {string} */ id, /** @type {any} */ o) => (id === 'd-1' && pages ? { entries: pages.slice(0, o.top), total: pages.length > o.top ? pages.length : null, more: pages.length > o.top, top: o.top, skip: 0 } : null));
    stub('versionCommit', async (/** @type {any} */ _c, /** @type {string} */ _d, /** @type {number} */ n) => { asked.push(n); return { message: whole('Huset: version ' + n, 'Ord ' + n, n) }; });
    let newest = 7; stub('documentVersions', async () => [{ document_id: 'd-1', version_index: newest }]);
    try {
      const args = { source: 'Historikserver', project: 'Bygglov', file: 'hus.ifc', limit: 3 };
      const r = await commands.run('cde_list_versions', args);
      assert.ok(r.ok, JSON.stringify(r));
      assert.deepEqual(r.result.entries.map((/** @type {any} */ e) => [e.kind, e.version, e.built_on, e.message]), [['conflict', null, 4, ''], ['version', 5, 4, 'Taket är lagt.\n\nTakstolarna står på bärlinjen.'], ['version', 4, null, 'Ord 4']]);
      assert.deepEqual([asked, r.result.total, r.result.truncated], [[4], 8, true], 'only the message that was missing');
      // Versions 6 and 7 are the latest and not among the entries: named, with the panel's words, which do not say which reason it is.
      assert.deepEqual([r.result.unlisted, r.result.unlisted_note], [[6, 7], t('elhistory.server.unchanged', { n: 2, list: D.require('ui/i18n').listOf(['6', '7']) })]);
      newest = 5; pages = pages.filter((e) => e.versionIndex !== 2); const gap = (await commands.run('cde_list_versions', Object.assign({}, args, { limit: 50 }))).result; assert.deepEqual([gap.unlisted, gap.truncated], [[2], false]);
      newest = 0; pages = house(); const all = (await commands.run('cde_list_versions', Object.assign({}, args, { limit: 50 }))).result; assert.deepEqual([all.unlisted, all.unlisted_note], [[], null], 'none left out');
      pages = /** @type {any} */ (null);
      const none = await commands.run('cde_list_versions', args);
      assert.ok(!none.ok && JSON.stringify(none).includes(t('elhistory.server.none')), 'a server without a history says so: ' + JSON.stringify(none));
    } finally { connectors.list = real; Object.assign(opencde, kept); }
  });

  test('version history: cde_compare_versions tells what differs between two versions as Jämför versioner does, in metres, and no person\'s name (P-1885, P-1908, P-2111)', async (assert) => {
    const commands = await D.ensure(['ai'], () => D.require('data/commands')).catch(() => D.require('data/commands')); const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde')); const connectors = D.require('api/connectors');
    const connector = { id: 'cde-diff-test', name: 'Jämförserver', baseUrl: 'https://cde.example.test/', family: { type: 'opencde' }, endpoints: [], auth: { type: 'none' } }; const kept = /** @type {Record<string, any>} */ ({}); const real = connectors.list; const asked = /** @type {any[]} */ ([]);
    const stub = (/** @type {string} */ k, /** @type {any} */ fn) => { kept[k] = opencde[k]; opencde[k] = fn; }; const at = (/** @type {number} */ x) => [[1, 0, 0, x], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]; const row = (/** @type {string} */ guid, /** @type {string} */ type, /** @type {string} */ name, more = {}) => Object.assign({ guid, type, name, storey: 'Plan 1' }, more);
    const json = { by: 'guid', unit_scale: { a: 1, b: 0.001 }, same: 4, added: [row('g-old', 'IfcWall', 'Vägg 3'), row('g-gone', 'IfcSlab', 'Platta')], removed: [row('g-new', 'IfcWall', 'Vägg 3'), row('g-actor', 'IfcActor', 'Petra Påhittad')], replaced: [{ old: 'g-new', new: 'g-old', why: 'place' }], dangling: [], changed: [
      row('g-same', 'IfcWall', 'Vägg 1', { attributes: [{ path: 'ObjectPlacement', old: at(5), new: at(5000) }] }),
      row('g-door', 'IfcDoor', 'Entré', { host: 'g-same', moved: { vector: [-1, 0, 0], distance: 1, turned: 0 }, attributes: [{ path: 'ObjectPlacement', old: at(5), new: at(4000) }, { path: 'OwnerHistory/OwningUser', old: 'Petra Påhittad', new: 'Olle Påhittad' }] })] };
    connectors.list = async (/** @type {any[]} */ ...a) => (await real.apply(connectors, a)).concat([connector]); stub('signedIn', () => true); stub('projects', async () => [{ project_id: 'p1', name: 'Bygglov' }]); stub('filesList', async () => [{ filename: 'hus.ifc', documentId: 'd-1', model: true }]);
    let answer = /** @type {any} */ (json); stub('versionDiff', async (/** @type {any} */ _c, /** @type {string} */ id, /** @type {number} */ x, /** @type {number} */ y) => { asked.push([id, x, y]); return answer; });
    try {
      const args = { source: 'Jämförserver', project: 'Bygglov', file: 'hus.ifc', a: 1, b: 2, limit: null }; const r = await commands.run('cde_compare_versions', args); assert.ok(r.ok, JSON.stringify(r)); const got = r.result;
      assert.deepEqual(asked, [['d-1', 2, 1]], 'the later version is this side'); assert.deepEqual(got.counts, { added: 1, removed: 1, changed: 1 }); assert.deepEqual([got.added[0].guid, got.added[0].name, got.removed[0].guid], ['g-actor', null, 'g-gone']);
      assert.deepEqual([got.changed.length, got.changed[0].guid, got.changed[0].host, got.changed[0].host_name, got.changed[0].fields], [1, 'g-door', 'g-same', null, [{ name: 'placering', then: '4.000, 0.000, 0.000', now: '5.000, 0.000, 0.000', by: '1.000, 0.000, 0.000' }]], 'one in another unit that stands where it stood is no change');
      assert.deepEqual(got.new_guids.map((/** @type {any} */ e) => [e.guid, e.was, e.sure, e.why]), [['g-new', 'g-old', true, 'place']]); assert.ok(got.withheld === 2 && !/Påhittad/.test(JSON.stringify(got)), 'no person: ' + JSON.stringify(got));
      const cut = (await commands.run('cde_compare_versions', Object.assign({}, args, { limit: 1 }))).result; assert.equal(cut.truncated, false, 'one of each is all there is');
      const same = await commands.run('cde_compare_versions', Object.assign({}, args, { b: 1 })); assert.ok(!same.ok && JSON.stringify(same).includes(t('commands.err.cde.same'))); answer = null; const none = await commands.run('cde_compare_versions', args); assert.ok(!none.ok && JSON.stringify(none).includes(t('compare.server.nodiff')), JSON.stringify(none));
    } finally { connectors.list = real; Object.assign(opencde, kept); }
  });
})();
