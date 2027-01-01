// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for the harness's choice of tests: ?files=, ?shard=, ?serial= and ?only=, and the split by time. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test, leftOpen, partition, pick } = D.require('tests/harness');

  const ALL = [
    { name: 'a: one', file: 'a.test.js', serial: false },
    { name: 'a: two', file: 'a.test.js', serial: false },
    { name: 'b: one', file: 'b.test.js', serial: true },
    { name: 'b: two', file: 'b.test.js', serial: false },
    { name: 'c: one', file: 'c.test.js', serial: false },
    { name: 'd: one', file: 'd.test.js', serial: false },
  ];
  const names = (params, weights = {}) => pick(ALL, new URLSearchParams(params), weights).tests.map((t) => t.name);

  test('harness: the parts of the suite hold every file once, keep its order and come out the same each time', (assert) => {
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const weights = { a: 50, b: 5, c: 20, d: 20, e: 1, f: 1 };
    const parts = partition(files, weights, 3);
    assert.deepEqual(parts.flat().sort(), files, 'every file once');
    assert.deepEqual(partition(files, weights, 3), parts, 'the same split again');
    for (const p of parts) assert.deepEqual(p, files.filter((f) => p.includes(f)), 'in the order of the suite');
    const load = parts.map((p) => p.reduce((s, f) => s + (weights[f] === undefined ? 1 : weights[f]), 0));
    assert.deepEqual(load, [50, 25, 23], 'the heaviest alone, the rest evened out (g counts as one second)');
    assert.deepEqual(partition(files, weights, 1), [files], 'one part is the suite');
    assert.equal(partition(['a'], {}, 4).filter((p) => p.length).length, 1, 'more parts than files leaves some empty');
  });

  test('harness: ?files= and ?only= choose tests, ?serial= keeps the files that measure time apart, and the parts of ?shard= add up', (assert) => {
    assert.deepEqual(names('files=a,c.test.js'), ['a: one', 'a: two', 'c: one'], 'with or without .test.js');
    assert.deepEqual(names('files=tests/b.test.js&only=two'), ['b: two'], 'both together');
    assert.deepEqual(names('serial=only'), ['b: one', 'b: two'], 'the whole file of a serial test');
    assert.deepEqual(names('serial=skip'), ['a: one', 'a: two', 'c: one', 'd: one']);
    const weights = { 'a.test.js': 10, 'c.test.js': 1, 'd.test.js': 1 };
    const parts = [1, 2].map((i) => names(`serial=skip&shard=${i}/2`, weights));
    assert.deepEqual(parts, [['a: one', 'a: two'], ['c: one', 'd: one']], 'split by time');
    assert.deepEqual(parts.flat().sort(), names('serial=skip').sort(), 'the parts together are the whole');
    const bad = pick(ALL, new URLSearchParams('files=zz&shard=3/2&serial=maybe'), {}).errors;
    assert.equal(bad.length, 3, 'an unknown file, a part that does not exist and a wrong serial are errors: ' + bad.join('; '));
  });

  D.require('tests/harness').restores('test.harness.new', 'test.harness.had', 'dataspatium.test.new', 'dataspatium.test.had');
  test('harness: the settings a file names are as they were when it is done, and no others are touched', async (assert) => {
    const { putBack, consentKept } = D.require('tests/harness'); const idb = D.require('platform/storage/idb'); const file = 'harness.test.js';
    try {
      await idb.setSetting('test.harness.new', 'b'); await idb.setSetting('test.harness.had', 'b'); await idb.setSetting('test.harness.other', 'b');
      await putBack(file, new Map([['app test.harness.had', JSON.stringify({ key: 'test.harness.had', value: 'a' })]]));
      assert.deepEqual([await idb.getSetting('test.harness.new', null), await idb.getSetting('test.harness.had', null), await idb.getSetting('test.harness.other', null)], [null, 'a', 'b']);
      localStorage.setItem('dataspatium.test.new', 'b'); localStorage.setItem('dataspatium.test.had', 'b'); await putBack(file, new Map([['dataspatium.test.had', 'a']]));
      assert.deepEqual([localStorage.getItem('dataspatium.test.new'), localStorage.getItem('dataspatium.test.had')], [null, 'a'], 'the browser\'s own storage too');
      assert.equal(await D.require('platform/consent').state('stun'), 'granted', 'all are granted on this page'); assert.ok(['granted', 'denied', null].includes(await consentKept('stun')));
    } finally { for (const k of ['new', 'had', 'other']) await idb.deleteSetting('test.harness.' + k); localStorage.removeItem('dataspatium.test.new'); localStorage.removeItem('dataspatium.test.had'); }
  });

  test('harness: datasets and settings that a file leaves are told by name, never by what a setting holds', (assert) => {
    const { differs } = D.require('tests/harness'); const of = (/** @type {any} */ d, /** @type {any} */ s) => ({ datasets: new Map(Object.entries(d)), settings: new Map(Object.entries(s)) });
    const said = differs(of({ a: 'Var här', b: 'Borta' }, { same: '1', other: 'x', away: 'y', 'app backup.lastAt': '1' }), of({ a: 'Var här', c: 'Ny' }, { same: '1', other: 'hemligt', fresh: 'hemligt', 'app backup.lastAt': '2', 'app validation:ds_ab12': 'x', 'app component:pyodide': 'x', 'app api:connectors': '{"key":"api:connectors","value":[]}' }));
    assert.deepEqual(said, { datasets: ['"Ny"', '"Borta" is GONE, which was there before'], settings: ['other (changed)', 'fresh', 'away (gone)'] });
  });

  test('harness: work that never ends fails by its own time, says what was found and lets the rest go on, and work that ends is not touched (P-3131)', async (assert) => {
    const { within } = D.require('tests/harness'); let ended = 0;
    await assert.throws(() => within(new Promise(() => {}), 40, 'the answer', () => { ended++; return 'busy'; }), /^the answer has not come in 0 s: busy$/); assert.equal(ended, 1);
    assert.equal(await within(Promise.resolve(7), 40, 'x', () => { ended++; return ''; }), 7); await assert.throws(() => within(Promise.reject(new Error('own')), 40, 'x', () => ''), /^own$/);
    await new Promise((r) => setTimeout(r, 80)); assert.equal(ended, 1, 'nothing is ended after an answer');
  });

  test('harness: a modal dialog that a test leaves open is named by its words, one that lets the page be used is not (P-2147)', (assert) => {
    const make = (words) => { const d = document.createElement('dialog'); d.textContent = words; document.body.appendChild(d); return d; };
    const own = (list) => list.filter((x) => mine.includes(x.el)).map((x) => x.words); const mine = [make('Granska  innan\nfilen sparas'), make('Bredvid')];
    try {
      assert.deepEqual(own(leftOpen()), [], 'none is open');
      mine[1].show(); mine[0].showModal(); assert.deepEqual(own(leftOpen()), ['Granska innan filen sparas'], 'the modal one alone');
      mine[0].close(); assert.deepEqual(own(leftOpen()), [], 'closed');
    } finally { for (const d of mine) d.remove(); }
  });

  test('harness: ?datum= moves now and new Date() in the page, its frames and its workers, and nothing else (P-3304)', async (assert) => {
    const frame = document.createElement('iframe'); document.body.appendChild(frame);
    try {
      const own = /** @type {any} */ (frame.contentWindow); const Real = own.Date; delete Real.movedDays; const before = Real.now(); /** @type {any} */ (globalThis).moveClock(own, 59); const ahead = own.Date.now() - before;
      assert.ok(Math.abs(ahead - 59 * 86400000) < 5000, 'so many days ahead: ' + ahead); assert.ok(Math.abs(new own.Date().getTime() - own.Date.now()) < 5000, 'new Date() too');
      assert.equal(new own.Date(2026, 0, 2, 3).getTime(), new Real(2026, 0, 2, 3).getTime(), 'a day that is named stays'); assert.equal(new own.Date('2026-05-01').toISOString(), '2026-05-01T00:00:00.000Z');
      assert.ok(new Real(0) instanceof own.Date && new own.Date() instanceof Real && new own.Date(0).constructor === own.Date && typeof own.Date() === 'string', 'a date is a date in both'); assert.equal(own.Date.UTC(1970, 0, 2), 86400000);
    } finally { frame.remove(); }
    const asked = /[?&]datum=(\d{4}-\d\d-\d\d)/.exec(location.search); if (!asked) return;
    const url = URL.createObjectURL(new Blob(['postMessage(Date.now())'], { type: 'text/javascript' })); const worker = new Worker(url);
    try {
      const there = await new Promise((resolve, reject) => { worker.onmessage = (ev) => resolve(ev.data); worker.onerror = reject; }); assert.ok(Math.abs(there - Date.now()) < 60000, 'the worker has the same day');
      assert.ok(Math.abs(Date.parse(asked[1] + 'T12:00') - Date.now()) < 2 * 86400000, 'the day asked for');
    } finally { worker.terminate(); URL.revokeObjectURL(url); }
  });
})();
