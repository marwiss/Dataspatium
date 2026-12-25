// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through what the shell says and asks: a download stopped, the reminder of a backup, a question about the network, a guide, sample models, georeferencing, and the two questions that open a model's checks.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { walk, take, waitFor, wait, say } = D.require('tests/gang');
  void take; void waitFor; void wait; void say;
  const w = walk(test, 'shell'); const { step, end } = w;
  step('Avbryt hämtningen', async (assert, g) => {
    let stopped = 0; const job = D.downloads.begin({ label: 'Gångens hämtning', name: 'Gångens hämtning', total: 1000, size: 1000, group: 'gang', abort: () => { stopped++; }, onAbort: () => { stopped++; } }); g.say('began: ' + JSON.stringify(Object.keys(job || {})));
    job.update(250); await wait(700); await g.press(/^Aktivitet/); g.say('the activity: ' + g.names().join(' | ')); await g.press('Avbryt hämtningen'); await wait(200); g.say(`stopped ${stopped}, left ${D.downloads.list().length}, signal ${job.signal && job.signal.aborted}`); const over = stopped || (job.signal && job.signal.aborted); if (!over && job.done) job.done(); assert.ok(over, 'the download is stopped'); return 'the download was told to stop';
  });
  step('Säkerhetskopiera nu', async (assert, g) => {
    const ds = await take('a;b\n1;2\n', 'kopia.csv', {}, 'Gångens kopia'); w.at.made.push(ds.id); await waitFor(() => g.shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'it'); const n = g.saved.length;
    const ws = D.require('data/workspace'); const real = ws.backupStatus; ws.backupStatus = async () => ({ due: true, lastAt: null, daysSince: null }); try { await g.shell.remindBackup(); } finally { ws.backupStatus = real; }
    const said = g.read('.dm-toast'); assert.ok(/aldrig säkerhetskopierats/.test(said), said); await g.press('Säkerhetskopiera nu'); const f = await g.file(n, 60000); const files = await D.require('platform/storage/zip').readZip(f.blob); const names = Object.keys(files); assert.ok(names.some((x) => x.includes(ds.id)), names.slice(0, 20).join()); return `${f.name}: ${names.length} files; ${said}`;
  });
  step('Kom ihåg valet', async (assert, g) => {
    const consent = D.require('platform/consent'); const dialog = D.require('ui/consent-dialog'); const before = await consent.state?.('basemaps'); const answers = [];
    for (const keep of [true, false]) { const ask = dialog.ask(g.shell, 'basemaps', { host: 'karta.exempel.invalid', label: 'Prov' }); await waitFor(() => g.top(), 5000, 'the question'); if (keep) g.say('the question: ' + g.read()); if (!keep) await g.press('Kom ihåg valet'); await g.press('Tillåt'); answers.push(await ask); }
    g.say(JSON.stringify([before, answers])); assert.deepEqual(answers.map((x) => [x.allow, x.remember]), [[true, true], [true, false]]); return JSON.stringify(answers);
  });
  step('Visa tabellen, Öppna diagrammet (guiden)', async (assert, g) => {
    D.net.virtual('tests/gangguide/', () => Promise.resolve({ kind: 'text', data: JSON.stringify({ values: ['0000', '0180', '1480'].map((m, i) => ({ kpi: 'N01951', period: 2023, municipality: m, values: [{ gender: 'T', count: 1, status: '', value: [10000000, 980000, 590000][i], isdeleted: false }] })) }), status: 200, contentType: 'application/json' }));
    const connectors = D.require('api/connectors'); const get = connectors.get; connectors.get = async (id) => { const c = JSON.parse(JSON.stringify(await get(id))); c.baseUrl = 'dataspatium-asset://tests/gangguide/' + id; if (c.family && c.family.urls) for (const k of Object.keys(c.family.urls)) c.family.urls[k] = c.baseUrl; return c; };
    D.require('platform/consent').setAsker(async () => ({ allow: true, remember: false }));
    try { await g.mode('inhamta'); g.say('Inhämta: ' + g.names('.dm-left').join(' | ')); await g.press(/^Guider/); await wait(400); g.say('guides: ' + g.names('.dm-center').join(' | ')); await g.press(/nyckeltal|Kolada|kommuner/i, { inside: '.dm-center' }); await wait(300); g.say('one: ' + g.read()); await g.press('Kör guiden'); await waitFor(() => g.names().includes('Visa tabellen'), 30000, 'the end; ' + g.read()); const said = g.read('.dm-success');
      const done = g.shell.store.get().datasets[0]; void done; await g.press('Visa tabellen'); await waitFor(() => g.shell.store.get().mode === 'bearbeta', 15000, 'Bearbeta'); await wait(800); const cells = g.read(); assert.ok(/980\s?000/.test(cells), cells.slice(0, 500)); w.at.made.push(g.shell.store.get().selectedId);
      await g.mode('inhamta'); await wait(300); g.say('back in Inhämta: ' + g.names('.dm-center').join(' | ')); if (!g.names().includes('Öppna diagrammet')) { await g.press(/^Guider/); await wait(400); await g.press(/nyckeltal|Kolada|kommuner/i, { inside: '.dm-center' }); await wait(300); await g.press('Kör guiden'); } await g.press('Öppna diagrammet', { ms: 30000 }); w.at.made.push(g.shell.store.get().selectedId); await waitFor(() => g.root.querySelector('.dm-chart-preview canvas, .dm-chart-preview svg'), 20000, 'the chart'); return said; }
    finally { connectors.get = get; D.require('platform/consent').setAsker(async () => ({ allow: false, remember: false })); }
  });
  step('Öppna federerad', async (assert, g) => {
    await g.mode('inhamta'); await g.press(/^Exempelmodeller/); await wait(500); g.say('samples: ' + g.names('.dm-center').join(' | ').slice(0, 900)); const before = new Set(g.shell.store.get().datasets.map((d) => d.id)); const cards = g.seen('[data-sample-set]'); g.say('sets: ' + cards.map((c) => c.innerText.replace(/\s+/g, ' ').slice(0, 220)).join(' || '));
    // The files are on another site: what is fetched is given here, each a small model of the test's own.
    const components = D.require('platform/components'); const ensure = components.ensure; const asked = /** @type {string[]} */ ([]); components.ensure = async (/** @type {any} */ spec) => { asked.push(spec.urls[0]); return new TextEncoder().encode(D.require('tests/fixtures/ifc').ifcText({ walls: 2 + asked.length, name: spec.id })); };
    try {
      const btn = Array.from(cards[0].querySelectorAll('button')).find((b) => /Öppna federerad/.test(b.textContent)); assert.equal(await g.at(btn), ''); await waitFor(() => g.shell.store.get().mode !== 'inhamta', 90000, 'it opens; ' + g.read('.dm-toast')); await wait(2000); const now = g.shell.store.get().datasets.filter((d) => !before.has(d.id)); for (const d of now) w.at.made.push(d.id);
      const host = g.shell.store.get().selectedId; const links = await (await D.ensure(['kontrollera'], () => D.require('data/model-links'))).read(host); assert.deepEqual([now.length, links.length, asked.length], [4, 3, 2], 'four models, three linked to the first; two are on another site, two come with the app'); return `${now.map((d) => d.name).join(', ')}; ${g.shell.store.get().mode}; ${g.read('.dm-toast')}`;
    } finally { components.ensure = ensure; }
  }, 180000);
  step('Är filen hel?, Följer huset byggreglerna?, Visa Georeferering', async (assert, g) => {
    const ds = await take(D.require('tests/fixtures/ifc').ifcText({ walls: 4, doors: 2, spaces: 2 }), 'fraga.ifc', { format: 'model' }, 'Gångens fråga'); w.at.made.push(ds.id); await g.show(ds, 'kontrollera'); await waitFor(() => g.names().some((x) => x.startsWith('Är filen hel?')), 15000, 'the questions; ' + g.read()); const start = g.read('[data-check-asks]');
    await g.press(/^Är filen hel\?/); await wait(6000); const file = g.read('[data-check-asks]') || g.read(); g.say('file: ' + file + ' // ' + g.read('.dm-right').slice(0, 700));
    if (!g.names().some((x) => x.startsWith('Följer huset'))) await g.press(/Tillbaka|Alla kontroller/); await g.press(/^Följer huset byggreglerna\?/); await wait(8000); const rules = g.read('[data-check-asks]') || g.read(); g.say('rules: ' + rules.slice(0, 700) + ' // ' + g.read('.dm-right').slice(0, 700)); g.say('buttons: ' + g.names().join(' | ').slice(0, 900));
    await D.require('tests/open-check').open(g.root, 'georef'); await wait(200); if (g.names().includes('Kontrollera georefereringen')) await g.press('Kontrollera georefereringen'); await wait(1500); const geo = g.read('.dm-right'); g.say('georef: ' + geo.slice(0, 900)); await g.press('Visa Georeferering'); await wait(2500); const st = g.shell.store.get(); const right = g.read('.dm-right'); assert.ok(/Georeferering/.test(right), st.mode + ': ' + right.slice(0, 600)); return `${start} -> ${file.slice(0, 200)} -> ${st.mode}: ${right.slice(0, 200)}`;
  }, 180000);
  end();
})();
