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

  /** A sheet's settings are kept beside the model, so its time of saving moves as when the form saves them; the file and the tables do not. */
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

  test('commands-sheets: cleanup', async () => { for (const id of made) await datasets.remove(id).catch(() => {}); });
})();
