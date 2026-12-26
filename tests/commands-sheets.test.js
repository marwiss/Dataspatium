// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the commands for a model's sheets (P-2838, B-412): every setting has its words, a sheet is added, changed and taken away
 * with what was asked for or an error that says how it is written, an open form follows, the title block takes a logotype out of the
 * workspace, and a sheet is drawn as a picture and a PDF. The house is made up. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const drawings = D.require('data/model-drawings'); const settings = D.require('data/sheet-settings'); const t = D.require('ui/i18n').t;
  commands.setStrict(true);
  /** @type {string[]} */ const made = []; const yes = { approve: async () => true };
  const model = async (name) => { const d = await D.require('io/import').run(new File([D.require('tests/fixtures/drawing-house').ifcText()], name + '.ifc'), { format: 'ifc' }, null, name); made.push(d.id); return d; };
  const run = async (assert, name, args) => { const got = await commands.run(name, args, yes); assert.ok(got.ok, name + ': ' + got.error); return got.result; };
  const refused = async (assert, name, args, text) => { const bad = await commands.run(name, args, yes); assert.ok(!bad.ok && bad.error === text, JSON.stringify([bad, text])); };

  /** A sheet's settings are kept beside the model, so the sheets' own time moves, and neither the content's (P-2870), nor the file, nor the tables. */
  const sha = async (bytes) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)))).join();
  test('commands-sheets: every setting is told in both languages, and what is not taken is found', async (assert) => {
    const all = (await run(assert, 'list_sheet_settings', {})).settings; assert.equal(all.length, Object.keys(settings.SETTINGS).length);
    for (const x of all) assert.ok(x.about && !x.about.startsWith('sheetset.') && x.value, JSON.stringify(x));
    const schedule = (await run(assert, 'list_sheet_settings', { kind: 'schedule' })).settings.map((x) => x.setting); assert.ok(schedule.includes('schedule') && !schedule.includes('cut'), schedule.join());
    const kept = (d) => drawings.normalise({ drawings: [d] }).drawings[0]; const lost = (d) => settings.lost(d, kept(d));
    const plan = { kind: 'plan', storey: 'Plan 1' };
    for (const [more, want] of /** @type {Array<[any, string]>} */ ([[{}, ''], [{ paper: 'A3', orientation: 'landscape', measures: 'walls', grid: true, phase: '', qr: false, notes: [] }, ''], [{ paper: 'A4' }, 'paper'], [{ cut: 90 }, 'cut'], [{ detail: 'A' }, 'detail'], [{ side: '+x' }, 'side'], [{ turn: 80 }, 'turn'],
      [{ notes: [{ text: 'Ny', at: [1, 2] }, { text: '', at: [1, 2] }] }, 'notes'], [{ notes: [{ text: 'x'.repeat(300), at: [1, 2] }] }, 'notes[0]'], [{ signs: [{ kind: 'cloud', points: [[0, 0], [1, 1]] }] }, 'signs'], [{ signs: [{ kind: 'line', points: [[0, 0], [1, 1], [2, 0]], text: 'Rör' }] }, ''],
      [{ services: { show: 'air', flow: false } }, ''], [{ services: { show: 'gas' } }, 'services.show'], [{ linked: { a: 'red' } }, 'linked'], [{ linked: { a: 'grey', b: 'red' } }, 'linked.b'], [{ also: [{ kind: 'view3d', from: 'ne' }, { kind: 'section', id: 'A', axis: 'x' }] }, ''], [{ also: [{ kind: 'map', scale: 7 }] }, 'also.scale'], [{ also: [{ kind: 'plan', storey: 'Plan 1', cut: 99 }] }, 'also.cut'],
      [{ revisions: { rows: [{ revision: 'A', date: '2026-12-25', text: 'Ny dörr', status: 'KLAR' }] } }, 'revisions[0]']])) assert.equal(lost(Object.assign({}, plan, more)), want, JSON.stringify(more).slice(0, 120));
    return 'ok';
  });

  test('commands-sheets: a changed sheet has a time of its own, and what is computed from the content stands (P-2870)', async (assert) => {
    const m = await model('Tidshuset'); await datasets.flushSaves(); const at = async () => { const d = await datasets.get(m.id); return { content: d.updatedAt, sheets: d.drawingsAt || '', changed: datasets.changedAt(d), version: await datasets.version(m.id) }; };
    const was = await at(); assert.deepEqual([was.sheets, was.changed], ['', was.content]); const heard = []; const off = datasets.subscribe((type, x) => { if (x && x.id === m.id) heard.push(type); });
    const out = (await run(assert, 'export_dataset', { dataset: m.id, format: 'model-drawings-svg', sheets: [1] })).files[0]; await new Promise((r) => { setTimeout(r, 5); });
    try { await run(assert, 'update_sheet', { dataset: m.id, sheet: 1, settings: { scale: 50 } }); } finally { off(); }
    const now = await at(); assert.deepEqual([now.content, now.version], [was.content, was.version], 'the content is the same'); assert.ok(now.sheets > was.content && now.changed === now.sheets, JSON.stringify(now)); assert.ok(heard.includes('updated') && heard.includes('saved'), 'the views are told: ' + heard.join());
    const old = await commands.run('fetch_file', { file: out }, yes); assert.ok(!old.ok && old.error === t('commands.err.file.old', { name: out }), 'a file drawn of the old sheets is not handed out: ' + JSON.stringify(old).slice(0, 200)); commands.take(out);
    // A change of the content that waits is not hidden behind the sheet's.
    const handle = await datasets.ensureOpen(m.id); await handle.engine.run("update data set namn = 'Ny' where rowid = (select min(rowid) from data)"); datasets.scheduleSave(m.id, 60000); await new Promise((r) => { setTimeout(r, 5); });
    await run(assert, 'update_sheet', { dataset: m.id, sheet: 1, settings: { scale: 100 } }); assert.ok((await at()).content > now.sheets, 'both'); await datasets.flushSaves();
    return 'ok';
  });

  test('commands-sheets: a sheet is added, changed and taken away, an open form follows, and the model stays as it is', async (assert) => {
    const m = await model('Ritbladshuset'); const file = async () => sha((await D.require('data/model').original(m.id)).bytes); const was = [await file(), datasets.contentMarker(m.id)];
    const first = await run(assert, 'list_sheets', { dataset: m.id }); assert.equal(first.defined, false); assert.ok(first.sheets.length >= 7 && first.storeys.length, JSON.stringify(first.storeys)); const storey = first.storeys[0]; const n = first.sheets.length;
    const no = await commands.run('add_sheet', { dataset: m.id, settings: { kind: 'plan', storey } }); assert.ok(!no.ok && no.refused, 'never without the person');
    const own = { kind: 'plan', storey: storey.toUpperCase(), name: 'Bygglovsplan', paper: 'A2', scale: 50, text: 3.5, notes: [{ text: 'Ny dörr', at: [1, 2], to: [2, 0.2] }], signs: [{ kind: 'level', points: [[1, 1]], text: '+0,00' }], tags: [{ cls: 'IFCWALL', paths: ['Name'] }], styles: 'app', legend: true };
    const added = await run(assert, 'add_sheet', { dataset: m.id, settings: own, before: 1 });
    assert.deepEqual([added.sheet, added.title, added.sheets, added.settings.storey, added.settings.scale, added.settings.notes[0].to], [1, 'Bygglovsplan', n + 1, storey, 50, [2, 0.2]]);
    const next = await run(assert, 'update_sheet', { dataset: m.id, sheet: 1, settings: JSON.stringify({ scale: 100, legend: null, also: [{ kind: 'view3d', from: 'ne' }] }) });
    assert.deepEqual([next.settings.scale, next.settings.legend, next.before.scale, next.before.legend, next.settings.notes.length, next.settings.also.length], [100, undefined, 50, true, 1, 1]);
    const S = settings.SETTINGS; const kinds = S.side[1].join(', ');
    await refused(assert, 'update_sheet', { dataset: m.id, sheet: 1, settings: { paper: 'A4' } }, t('commands.sheet.err.value', { name: 'paper', value: S.paper[0] }));
    await refused(assert, 'update_sheet', { dataset: m.id, sheet: 1, settings: { side: '+x' } }, t('commands.sheet.err.kind', { name: 'side', kind: 'plan', list: kinds }));
    await refused(assert, 'update_sheet', { dataset: m.id, sheet: 1, settings: { ifc: '0'.repeat(22) } }, t('commands.sheet.err.unknown', { name: 'ifc', list: Object.keys(S).join(', ') }));
    await refused(assert, 'update_sheet', { dataset: m.id, sheet: 1, settings: { storey: 'Vind' } }, t('commands.sheet.err.storey', { name: 'Vind', list: first.storeys.join(', ') }));
    await refused(assert, 'update_sheet', { dataset: m.id, sheet: 99, settings: { scale: 50 } }, t('commands.sheet.err.number', { n: 99, of: n + 1 }));
    await refused(assert, 'add_sheet', { dataset: m.id, settings: { scale: 50 } }, t('commands.sheet.err.value', { name: 'kind', value: S.kind[0] }));
    assert.equal((await run(assert, 'list_sheets', { dataset: m.id })).sheets[0].settings.paper, 'A2', 'a refused change changes nothing');
    // The form that shows the sheets keeps what waits in it, and shows what the command made.
    const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); const state = { index: 0 }; const form = formMod.create(m.id, state);
    try {
      const deadline = Date.now() + 20000; const scale = () => form.side.querySelector('[data-drawing-scale] select, select[data-drawing-scale], [data-drawing-scale]'); while (!form.side.children.length && Date.now() < deadline) await new Promise((r) => setTimeout(r, 30));
      assert.ok(form.side.children.length, 'the form is drawn'); await form.blob('svg').catch(() => null);
      await run(assert, 'update_sheet', { dataset: m.id, sheet: 1, settings: { name: 'Ändrad utifrån' } });
      assert.ok(Array.from(form.side.querySelectorAll('option')).some((o) => /Ändrad utifrån/.test(o.textContent || '')) || form.side.innerHTML.includes('Ändrad utifrån'), 'the form has the changed sheet ' + !!scale());
    } finally { form.dispose(); }
    const gone = await run(assert, 'delete_sheet', { dataset: m.id, sheet: 1 }); assert.deepEqual([gone.deleted.name, gone.sheets], ['Ändrad utifrån', n]);
    assert.deepEqual([await file(), datasets.contentMarker(m.id)], was, 'the model itself is not changed');
    return 'ok';
  }, 120000);

  test('commands-sheets: the title block takes a logotype out of the workspace, and a sheet is drawn', async (assert) => {
    const m = await model('Namnrutehuset');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 30" width="80" height="30"><rect width="80" height="30" fill="#246"/></svg>';
    const canvas = document.createElement('canvas'); canvas.width = 80; canvas.height = 30; const c2 = /** @type {any} */ (canvas.getContext('2d')); c2.fillRect(0, 0, 80, 30);
    const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png')); const pictures = await D.require('io/import').runFiles([new File([/** @type {any} */ (png)], 'logotyp.png', { type: 'image/png' })], { format: 'images' }, 'Logotyp'); made.push(pictures.id); assert.ok(svg);
    const set = await run(assert, 'update_title_block', { dataset: m.id, property: 'Exempelby 1:2', drawn: 'Ritaren', logo: 'Logotyp' }); assert.deepEqual(set.title_block, { property: 'Exempelby 1:2', drawn: 'Ritaren', responsible: null, logo: true });
    const less = await run(assert, 'update_title_block', { dataset: m.id, drawn: '' }); assert.deepEqual(less.title_block, { property: 'Exempelby 1:2', drawn: null, responsible: null, logo: true });
    await refused(assert, 'update_title_block', { dataset: m.id, logo: 'Logotyp', logo_file: 'annan.png' }, t('commands.sheet.err.logo', { name: 'Logotyp', list: 'logotyp.png' }));
    const got = await run(assert, 'render_sheet', { dataset: m.id, sheet: 1 }); assert.ok(/\.png$/.test(got.file), got.file); const blob = commands.take(got.file).blob; const bitmap = await createImageBitmap(blob); assert.ok(bitmap.width >= 2000 && bitmap.width > bitmap.height, `${bitmap.width} × ${bitmap.height}`);
    const page = await run(assert, 'render_sheet', { dataset: m.id, sheet: 1, format: 'svg' }); const text = await commands.take(page.file).blob.text(); assert.ok(text.includes('Exempelby 1:2') && text.includes('data:image/png'), 'the title block is on the sheet');
    const pdf = await run(assert, 'render_sheet', { dataset: m.id, sheet: 2, format: 'pdf' }); assert.equal((await commands.take(pdf.file).blob.text()).slice(0, 5), '%PDF-');
    const bare = await run(assert, 'update_title_block', { dataset: m.id, logo: '', property: '' }); assert.deepEqual(bare.title_block, { property: null, drawn: null, responsible: null, logo: false });
    return got.note || 'ok';
  }, 180000);

  test('commands-sheets: many sheets in one go, counted before they are made and shown one by one in the question (P-2841)', async (assert) => {
    const m = await model('Många blad'); const n = (await run(assert, 'list_sheets', { dataset: m.id })).sheets.length;
    const args = { dataset: m.id, of: 'walls', settings: { scale: 50, paper: 'A3' }, name: 'A-{nnn} {room}, {side} ({detail})', start: 7 };
    const told = await run(assert, 'check_sheets', args); assert.deepEqual([told.sheets, told.views, told.rooms, told.left_out], [2, 8, 2, []], JSON.stringify(told)); assert.ok(/^A-007 .*\(1\)$/.test(told.list[0].titles[0]) && /^A-008 .*\(4\)$/.test(told.list[1].titles[3]), JSON.stringify(told.list));
    assert.equal((await run(assert, 'list_sheets', { dataset: m.id })).sheets.length, n, 'counting makes nothing');
    const asked = await commands.explain('create_sheets', args); assert.deepEqual(asked.steps.map((x) => x.title), told.list.map((x) => x.titles.join(', ')));
    const got = await run(assert, 'create_sheets', args); assert.deepEqual([got.sheets, got.views, got.total, got.list], [2, 8, n + 2, told.list]);
    const all = (await run(assert, 'list_sheets', { dataset: m.id })).sheets; assert.ok(all[n].settings.also.length === 3 && all[n].settings.also.every((x) => x.scale === 50 && x.interior && !x.paper), JSON.stringify(all[n]).slice(0, 400));
    const drawn = await run(assert, 'render_sheet', { dataset: m.id, sheet: n + 1, format: 'svg' }); assert.ok((await commands.take(drawn.file).blob.text()).includes('A-007'));
    const north = await run(assert, 'check_sheets', { dataset: m.id, of: 'walls', sides: ['n'], per_sheet: 6 }); assert.deepEqual([north.sheets, north.views], [2, 2], 'a room never shares a sheet with another');
    const rooms = await run(assert, 'create_sheets', { dataset: m.id, of: 'rooms', per_sheet: 2, before: 1, settings: { scale: 50 } }); assert.deepEqual([rooms.sheets, rooms.views, rooms.list[0].sheet], [1, 2, 1]);
    const first = (await run(assert, 'list_sheets', { dataset: m.id })).sheets[0].settings; assert.ok(first.kind === 'plan' && first.crop.length === 4 && first.crop[2] - first.crop[0] > 5 && first.crop[2] - first.crop[0] < 9, JSON.stringify(first.crop));
    const plans = await run(assert, 'check_sheets', { dataset: m.id, of: 'storeys', settings: { kind: 'ceiling' } }); assert.deepEqual([plans.sheets, plans.rooms], [(await run(assert, 'list_sheets', { dataset: m.id })).storeys.length, 0]);
    await refused(assert, 'create_sheets', { dataset: m.id, of: 'storeys', settings: { crop: [0, 0, 1, 1] } }, t('commands.sheet.err.own', { name: 'crop' }));
    await refused(assert, 'check_sheets', { dataset: m.id, of: 'walls', settings: { paper: 'A4' } }, t('commands.sheet.err.value', { name: 'paper', value: settings.SETTINGS.paper[0] }));
    const bad = await commands.run('check_sheets', { dataset: m.id, of: 'rooms', rooms: ['Bastun'] }); assert.ok(!bad.ok && bad.error.includes('Bastun'), JSON.stringify(bad));
    return JSON.stringify(told.list[0].titles);
  }, 180000);

  test('commands-sheets: a plan has its name on the sheet, and the overall measure once on a side (P-2941)', async (assert) => {
    const m = await model('Måtthuset'); const words = async (n, format = 'svg') => { const out = await run(assert, 'render_sheet', { dataset: m.id, sheet: n, format }); const doc = new DOMParser().parseFromString(await commands.take(out.file).blob.text(), 'image/svg+xml'); return Array.from(doc.querySelectorAll('text')).map((x) => ({ text: (x.textContent || '').replace(/\s/g, ' '), y: Number(x.getAttribute('y')) })); };
    const named = await run(assert, 'create_sheets', { dataset: m.id, of: 'storeys', storeys: ['Plan 1'], settings: { paper: 'A3', scale: 50, measures: 'both' }, name: 'A-40-1-{nnn} {storey}' }); const said = await words(named.list[0].sheet);
    const given = named.list[0].titles[0]; assert.ok(/^A-40-1-\d{3} Plan 1$/.test(given), given); assert.equal(said.filter((x) => x.text === given).length, 1, JSON.stringify(said.map((x) => x.text)));
    // The house is 10 by 8 metres: 10 000 under the plan and over it, where the north wall's own length is the only measure.
    const long = said.filter((x) => x.text === '10 000'); assert.equal(long.length, 2, JSON.stringify(said.map((x) => x.text))); assert.equal(said.filter((x) => x.text === '8 000').length, 1); assert.ok(said.some((x) => x.text === '5 100') && said.some((x) => x.text === '7 300'), 'the chain past the openings and the other walls stay');
    // A sheet the app names itself says it once, and several drawings on a sheet have their names under them.
    const plain = await run(assert, 'add_sheet', { dataset: m.id, settings: { kind: 'plan', storey: 'Plan 1' } }); assert.ok(!(await words(plain.sheet)).some((x) => x.text === drawings.titleOf({ kind: 'plan', storey: 'Plan 1' })), 'nothing is said twice');
    const two = await run(assert, 'create_sheets', { dataset: m.id, of: 'rooms', per_sheet: 2, settings: { scale: 100 }, name: 'R{detail} {room}' }); const cells = (await words(two.list[0].sheet)).map((x) => x.text); for (const x of two.list[0].titles) assert.ok(cells.some((y) => y.startsWith(x)), x + ': ' + JSON.stringify(cells));
    return given;
  }, 120000);

  test('commands-sheets: an export takes some of the sheets, another paper and scale, and says what a format does not take (P-2841)', async (assert) => {
    const m = await model('Exporthuset'); const all = (await run(assert, 'list_sheets', { dataset: m.id })).sheets; const storey = all[0].settings.storey;
    const svg = async (args) => { const got = await run(assert, 'export_dataset', Object.assign({ dataset: m.id, format: 'model-drawings-svg' }, args)); return commands.take(got.files[0]).blob.text(); };
    const width = (text) => Number(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+)/.exec(text)[1]); const pages = (text) => (text.match(/id="ms\d+-/g) || []).map((x) => x.slice(4)).filter((x, i, a) => a.indexOf(x) === i).length;
    const one = await svg({ sheets: [2] }); const big = await svg({ sheets: [2], paper: 'A1', scale: 50 }); assert.ok(width(big) / width(one) > 1.9 && width(big) / width(one) < 2.1, `${width(one)} → ${width(big)}`); assert.ok(big.includes('1:50') && !one.includes('1:50 '), 'the scale is told');
    const two = await svg({ sheets: [3, 1, 3] }); assert.equal(pages(two), 2, 'each once'); const plans = await svg({ storeys: [storey.toUpperCase()] }); assert.equal(pages(plans), 1);
    assert.deepEqual((await run(assert, 'list_sheets', { dataset: m.id })).sheets, all, 'the sheets themselves stay');
    const pdf = await run(assert, 'export_dataset', { dataset: m.id, format: 'model-drawings', sheets: [1] }); assert.equal(((await commands.take(pdf.files[0]).blob.text()).match(/\/Type \/Page\b/g) || []).length, 1);
    const with_ = (more) => Object.assign({ dataset: m.id, format: 'model-drawings' }, more);
    await refused(assert, 'export_dataset', with_({ sheets: [99] }), t('commands.sheet.err.number', { n: 99, of: all.length })); await refused(assert, 'export_dataset', with_({ paper: 'A0' }), t('commands.export.err.value', { name: 'paper', value: 'A0', list: drawings.PAPERS.join(', ') }));
    await refused(assert, 'export_dataset', { dataset: m.id, format: 'csv', scale: 50 }, t('commands.export.err.format', { name: 'scale', format: 'csv' })); await refused(assert, 'export_dataset', with_({ sheets: [all.length], storeys: [storey] }), t('commands.export.err.none'));
    return `${pages(two)} · ${width(big)}`;
  }, 180000);

  test('commands-sheets: cleanup', async () => { for (const id of made) await datasets.remove(id).catch(() => {}); });
})();
