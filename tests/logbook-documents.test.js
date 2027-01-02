// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building's papers in its logbook (P-2007): what is expected by country with where it is written, a kind known by its own name in both languages, what has
 * ended, the same paper on several elements told once, an address that is no web address never a link, the steps, the section in Bearbeta, and with Python the
 * chain made by the core and read back.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const i18n = D.require('ui/i18n'); const t = i18n.t;
  const g = (n) => '0Doc' + String(n).padStart(18, '0');
  const load = () => D.ensure(['ai', 'analysera', 'import', 'export', 'draw']);
  const NONE = () => ({ schema: 'IFC4', old: false, diary: null, plans: {}, names: [], goal: null, papers: /** @type {any[]} */ ([]), events: [] });
  const errorOf = (fn) => { try { fn(); } catch (err) { return /** @type {Error} */ (err).message; } return ''; };
  const wallsOf = (text) => [...text.matchAll(/^#(\d+)\s*=\s*IFCWALL(?:STANDARDCASE)?\(/gm)].map((m) => Number(m[1]));
  async function house(lines = (/** @type {number[]} */ _w) => /** @type {string[]} */ ([])) {
    const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }); const walls = wallsOf(plain); const text = plain.replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => lines(walls).join('\n') + '\nENDSEC;' + gap + 'END-ISO');
    return { id: (await D.require('io/import').run(new File([text], 'handlingar.ifc'), { format: 'model' }, null, 'Handlingshus')).id, walls, bytes: new TextEncoder().encode(text) };
  }

  test('logbook documents: each country has its own list with where it is written, and every kind is known by its own name', async (assert) => {
    await load(); const p = D.require('analysis/logbook-documents');
    for (const code of ['SE', 'NO', 'DK', 'FI', 'IS']) { const list = p.expected(code); assert.equal(new Set(list.map((x) => x.kind)).size, list.length, code + ': each kind once'); assert.ok(list.some((x) => x.source) && ['operation', 'drawing', 'permit'].every((k) => list.some((x) => x.kind === k)), code); }
    assert.ok(p.expected('XX').every((x) => !x.source), 'a country that has not been read has the common ones alone'); assert.ok(p.expected('SE').find((x) => x.kind === 'passport').free); assert.ok(!p.expected('NO').some((x) => x.kind === 'fire'), 'not another country\'s');
    for (const kind of p.KINDS) assert.ok(p.kindsOf([p.kindName(kind)]).includes(kind), `${kind}: ${p.kindName(kind)}`);
    assert.deepEqual(['Avfallshanteringsplan rivning', 'OVK-protokoll 2026', 'slutbesked_2026.pdf', 'Digital product passport', 'Kvitto', 'Hissbesiktning 2026'].map((x) => p.kindsOf([x])), [['wasteplan'], ['ovk'], ['permit'], ['productpass'], [], ['inspection']]);
    assert.ok(p.sourceText({ source: 'BR18' }).includes('BR18')); assert.ok(p.sourceText({ source: 'X', free: true }) !== p.sourceText({ source: 'X' })); return 'ok';
  });

  test('logbook documents: the steps refer to an address, a number or a file, and an address that is no web address is refused and never a link', async (assert) => {
    await load(); const p = D.require('analysis/logbook-documents'); const w = D.require('ai/write-tools'); const take = (steps) => { const cs = w.create('x'); for (const s of steps) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); } return steps; };
    const one = take(p.steps(NONE(), [5], { kind: 'energy', link: 'https://example.org/e.pdf', day: '2026-01-01', until: '2036-01-01' }, null)); assert.deepEqual(one.map((s) => s.args), [{ ids: [5], name: p.kindName('energy'), identification: 'https://example.org/e.pdf', location: 'https://example.org/e.pdf', purpose: p.kindName('energy'), created: '2026-01-01', valid_until: '2036-01-01' }]);
    const file = take(p.steps(NONE(), [5], { kind: 'operation' }, { name: 'du.pdf', sum: 'ab'.repeat(32) })); assert.deepEqual([file[0].args.name, file[0].args.identification, file[0].args.location], ['du.pdf', 'sha256:' + 'ab'.repeat(32), null]);
    const waste = take(p.steps(NONE(), [5], { kind: 'wasteplan', number: 'BN 2026-12', decided: '2026-03-04' }, null)); assert.deepEqual(waste.map((s) => s.tool), ['set_document', 'set_approval']); assert.deepEqual([waste[1].args.date, waste[1].args.identifier], ['2026-03-04', 'BN 2026-12']);
    assert.equal(p.steps(NONE(), [5], { kind: 'energy', number: '1', decided: '2026-03-04' }, null).length, 1, 'only that plan is approved here'); assert.deepEqual(p.steps(NONE(), Array.from({ length: 501 }, (_x, i) => i + 1), { kind: 'energy', number: '1' }, null).map((s) => s.args.ids.length), [500, 1]);
    const bad = (v, read = NONE()) => errorOf(() => p.steps(read, [5], Object.assign({ kind: 'energy' }, v), null));
    assert.deepEqual([bad({ link: 'javascript:alert(1)' }), bad({ link: 'file:///c:/x.pdf' }), bad({}), bad({ number: '1', day: '2026-13-01' }), bad({ number: '1', day: '2026-02-01', until: '2026-01-01' }), bad({ link: 'https://example.org/' + 'x'.repeat(260) }), bad({ number: '1' }, Object.assign(NONE(), { old: true }))],
      ['form.err.link', 'form.err.link', 'papers.err.none', 'event.err.day', 'papers.err.order', 'papers.err.number', 'event.err.old'].map((k) => t('logbook.' + k)));
    return 'ok';
  });

  test('logbook documents: one paper on two elements is told once, an ended one is still lacking, and nothing is made of the app\'s own guard', async (assert) => {
    await load(); const p = D.require('analysis/logbook-documents'); const events = D.require('data/log-events');
    const h = await house((walls) => ["#90001=IFCDOCUMENTINFORMATION('E-1','Energideklaration',$,'https://example.org/e.pdf',$,$,$,$,$,$,'2016-01-01T00:00:00',$,$,'2016-01-01','2026-01-01',$,$);", `#90002=IFCRELASSOCIATESDOCUMENT('${g(2)}',$,$,$,(#${walls[0]}),#90001);`, `#90003=IFCRELASSOCIATESDOCUMENT('${g(3)}',$,$,$,(#${walls[1]}),#90001);`,
      "#90004=IFCDOCUMENTREFERENCE('javascript:alert(1)','D-2','Drift och underh\\X2\\00E5\\X0\\ll',$,$);", `#90005=IFCRELASSOCIATESDOCUMENT('${g(5)}',$,$,$,(#${walls[0]}),#90004);`, "#90006=IFCDOCUMENTREFERENCE($,'x','StepIdGuard',$,$);", `#90007=IFCRELASSOCIATESDOCUMENT('${g(7)}',$,$,$,(#${walls[0]}),#90006);`]);
    const view = D.require('ui/bearbeta/log-documents').create({ datasetId: () => h.id }); document.body.append(view.el);
    try {
      const read = await events.load(h.bytes); const x = await p.gather(h.id, read, '2026-12-24'); assert.deepEqual(x.papers.map((y) => [y.kinds, y.until, y.state, y.count]), [[['energy'], '2026-01-01', 'ended', 2], [['operation'], '', '', 1]], JSON.stringify(x.papers));
      assert.ok(x.lacks.some((y) => y.kind === 'energy') === p.expected().some((y) => y.kind === 'energy') && !x.lacks.some((y) => y.kind === 'operation')); for (const y of x.lacks) assert.equal(p.sourceText(y).includes(i18n.t('logbook.papers.source.ended')), y.kind === 'energy', 'only the one that has ended is said to have: ' + y.kind); assert.ok(!p.sourceText({ kind: 'inspection', source: 'PBF (2011:338) 5 kap.', ended: true }).includes('..')); assert.deepEqual(p.missing(x).map((m) => [m.code, m.n]), [['papersended', 1]]); assert.ok(i18n.has('logbook.missing.papersended'));
      const tables = p.tables(x); assert.deepEqual(tables.map((y) => y.id), ['papers', 'paperslack']); for (const y of tables) assert.ok(i18n.has('logbook.table.' + y.id) && y.rows.every((r) => r.length === y.columns.length), y.id); assert.equal(p.text(x)[0].rows.length, 1);
      await view.show(read); assert.deepEqual(Array.from(view.el.querySelectorAll('a')).map((a) => a.getAttribute('href')), ['https://example.org/e.pdf'], 'one link, and not the other'); assert.ok(view.el.querySelector('[data-log-papers-state="ended"]') && !view.el.querySelector('[data-log-papers-add]'), 'without a change set nothing to add');
      assert.deepEqual((await D.require('platform/storage/idb').getSetting('log-due:' + h.id, null)).parts, { papers: ['2026-01-01'] });
    } finally { view.destroy(); view.el.remove(); await D.require('data/log-due').keep(h.id, 'papers', []); await D.require('data/datasets').remove(h.id).catch(() => null); }
    return 'ok';
  }, 60000);

  test('logbook documents in Rita: a lacking one is added from the list for the building or what is chosen, and a refused document leaves no file', async (assert) => {
    await load(); const files = D.require('data/log-files'); const h = await house(); const given = /** @type {any[][]} */ ([]); let refuse = ''; let picked = /** @type {number[]} */ ([]);
    const view = D.require('ui/bearbeta/log-documents').create({ datasetId: () => h.id, ops: () => [], picked: () => picked, addAll: async (steps) => { given.push(steps); return refuse ? { refused: { error: refuse } } : { refused: null }; } }); document.body.append(view.el); const q = (sel) => /** @type {any} */ (view.el.querySelector(sel));
    try {
      await view.show(NONE()); assert.ok(q('[data-log-papers-none]') && q('[data-log-papers-lacks]')); q('[data-log-papers-add-kind="operation"] button').click(); assert.equal(view.form().state.values.kind, 'operation'); view.state.file = { name: 'du.txt', type: 'text/plain', bytes: new Uint8Array([1, 2, 3]) };
      picked = [h.walls[0]]; refuse = 'Nej'; assert.equal(await view.form().go(), false); assert.equal((await files.list(h.id)).length, 0, 'no file left'); refuse = ''; assert.equal(await view.form().go(), true, view.form() && view.form().state.error); const kept = await files.list(h.id);
      assert.deepEqual([kept.length, given[1][0].args.identification, given[1][0].args.ids, view.state.open], [1, 'sha256:' + kept[0].sum, [h.walls[0]], false]);
      q('[data-log-papers-add] button').click(); view.form().state.values.link = 'javascript:alert(1)'; assert.equal(await view.form().go(), false); assert.equal(view.form().state.error, t('logbook.form.err.link')); assert.equal(given.length, 2);
      assert.equal(Array.from(view.el.querySelectorAll('dm-button')).filter((b) => !(b.getAttribute('title') || b.querySelector('button[data-tip]'))).length, 0, 'every button has a tip');
    } finally { view.destroy(); view.el.remove(); await D.require('data/datasets').remove(h.id).catch(() => null); }
    return 'ok';
  }, 60000);

  test('logbook documents: the core makes the references and the approval without errors, and they are read back', async (assert) => {
    await load(); await D.ensure(['engines']); const catalog = D.require('engines/python/catalog');
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const p = D.require('analysis/logbook-documents'); const events = D.require('data/log-events'); const w = D.require('ai/write-tools'); const h = await house();
    try {
      await D.require('data/python-bridge').bridge.start(); const read = await events.load(h.bytes); const cs = w.create(h.id);
      for (const s of [...p.steps(read, h.walls, { kind: 'wasteplan', number: 'BN 1', link: 'https://example.org/a.pdf', day: '2026-01-01', until: '2027-01-01', decided: '2026-03-04' }, null), ...p.steps(read, [h.walls[0]], { kind: 'drawing', link: 'https://example.org/r.pdf' }, null)]) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); }
      const res = await D.require('data/ifc-ops').previewChangeset(h.id, w.toWheel(cs)); assert.deepEqual((res.report.findings || []).filter((f) => f.level === 'error'), []); const back = await events.load(res.bytes);
      assert.deepEqual(back.papers.map((x) => [x.name, x.identification, x.location, x.day, x.until, x.purpose, x.count]).sort(), [[p.kindName('wasteplan'), 'BN 1', 'https://example.org/a.pdf', '2026-01-01', '2027-01-01', p.kindName('wasteplan'), h.walls.length], [p.kindName('drawing'), 'https://example.org/r.pdf', 'https://example.org/r.pdf', '', '', p.kindName('drawing'), 1]].sort());
    } finally { await D.require('data/datasets').remove(h.id).catch(() => null); }
    return 'ok';
  }, 240000);
})();
