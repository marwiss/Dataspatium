// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A municipality's ordinary Word file taken into use (P-1266, P-1267): what docgen/word-tags reads and marks, what data/plan-word
 * proposes, and a person's way through both dialogs (ui/bearbeta/plan-word). The Word files are made up (tests/fixtures/word-file).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { journey, waitFor } = D.require('tests/person');
  const { t } = D.require('ui/i18n');
  const datasets = D.require('data/datasets'); const dsFiles = D.require('data/dataset-files'); const zip = D.require('platform/storage/zip'); const word = D.require('tests/fixtures/word-file');
  const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const xmlOf = async (bytes) => new TextDecoder().decode((await zip.readZip(bytes))['word/document.xml']);
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const square = (e, n, w = 200) => { const geo = D.require('data/geo'); return { type: 'Polygon', coordinates: [[[e, n], [e + w, n], [e + w, n + w], [e, n + w], [e, n]].map((c) => geo.toWgs84({ type: 'Point', coordinates: c }, 'EPSG:3006').coordinates)] }; };

  test('plan word: the preview of a picture is as large as the scan takes it to be', async (assert) => { await D.ensure(['import']); assert.equal(D.require('io/importers/images').PREVIEW, 1600); });

  test('plan word: headings are read by style, level and basis, without the table of contents and deleted text; a file with bold lines only is said to be guessed', async (assert) => {
    await D.ensure(['bearbeta']); const wordTags = D.require('docgen/word-tags'); const got = await wordTags.read(await word.op());
    assert.deepEqual(got.parts.map((p) => [p.title, p.level]), [['Utvecklingsinriktning', 1], ['Trossö & hamnen', 2], ['Ställningstagande för Trossö', 2], ['Verksamhetsområden', 2], ['Eget avsnitt', 2]]);
    assert.ok(!got.guessed && got.parts[1].text.includes('Hamnen blir bostäder.') && !got.parts.some((p) => p.text.includes('Lyckeby')), 'deleted text is not read'); assert.deepEqual(got.names, ['Eget_avsnitt']);
    const bold = await wordTags.read(await word.bold()); assert.ok(bold.guessed); assert.deepEqual(bold.parts.map((p) => p.title), ['Bakgrund', 'Förslag']);
  });

  test('plan word: the marks are all that differs in the copy, and every other part is byte for byte the same', async (assert) => {
    const wordTags = D.require('docgen/word-tags'); const from = await word.op(); const kept = from.slice(); const { parts } = await wordTags.read(from);
    const made = await wordTags.tag(from, [1, 2, 3].map((i) => ({ name: 'del_' + i, from: parts[i].from, to: parts[i].to })));
    assert.ok(same(from, kept), 'the bytes given are left as they were');
    const [a, b] = [await zip.readZip(from), await zip.readZip(made)]; assert.deepEqual(Object.keys(b), Object.keys(a));
    for (const name of Object.keys(a)) if (name !== 'word/document.xml') assert.ok(same(a[name], b[name]), name);
    assert.equal((await xmlOf(made)).replace(/<w:bookmarkStart w:id="\d+" w:name="del_\d"\/>/g, '').replace(/<w:bookmarkEnd w:id="(?!4")\d+"\/>/g, ''), await xmlOf(from));
    assert.deepEqual((await wordTags.read(made)).parts.map((p) => p.names.join()), ['', 'del_1', 'del_2', 'del_3', 'Eget_avsnitt'], 'and read back');
  });

  test('plan word: a detailed plan\'s headings get their place in the annex, its motives their provisions, and the rest is told as unsure or left out', async (assert) => {
    const planWord = D.require('data/plan-word'); const got = await D.require('docgen/word-tags').read(await word.dp());
    const rows = [['anvandning', 'B', 'Bostäder', 'a'], ['egenskap', 'e1', 'Högsta byggnadsarea är 200 m²', 'b'], ['egenskap', 'p1', 'Placering minst 4 m från gränsen', 'c'], ['egenskap', 'n1', 'Marklov krävs', 'd']].map(([objekttyp, beteckning, formulering, objektid]) => ({ objekttyp, beteckning, formulering, objektid }));
    const list = planWord.tags(got.parts, rows, await D.require('data/plan-themes').load(), got.names); const at = (title) => list.find((x) => x.title.startsWith(title));
    assert.deepEqual(['Planens syfte', 'Geotekniska', 'Buller', 'Trafik'].map((x) => [at(x).tema, at(x).grupp, at(x).undergrupp, at(x).on]), [['Detaljplanens syfte', 'Syfte', '', true], ['Planeringsförutsättningar', 'Geotekniska förhållanden', '', true], ['Planeringsförutsättningar', 'Hälsa och säkerhet', 'Omgivningsbuller', true], ['Konsekvenser', 'Trafik', '', true]]);
    assert.deepEqual(list.filter((x) => x.kind === 'motive').map((x) => x.name), ['Motiv_B', 'Motiv_e1', 'Motiv_p1'], 'two table rows and a paragraph'); assert.deepEqual([at('Något helt annat').on, at('Något helt annat').grupp], [false, '']);
    assert.deepEqual(planWord.without(list, rows).map((x) => x.label), ['n1 Marklov krävs']);
  });

  const made = /** @type {any} */ ({});
  /** Answer the file dialog with a file while `act` runs. @param {File} file @param {() => Promise<any>} act */
  async function picking(file, act) { const files = D.require('platform/files'); const real = files.pick; files.pick = async () => [file]; try { return await act(); } finally { files.pick = real; } }
  const { part, end } = journey('plan word, a person', test, async () => {});

  part('makes sections of a Word file\'s headings, leaves one out, and the original stays as it was', async (assert, p, at) => {
    await D.ensure(['recipes']); const edit = D.require('data/plan-edit'); const delivery = D.require('data/plan-delivery');
    const meta = await D.require('data/plan-new').create({ kommunkod: '1880', boundary: false }); at.made.push(meta.id); made.op = meta.id;
    const area = (innehallstyp, namn, e) => edit.addArea(meta.id, { tema: 'markochvattenanvandning', innehallstyp, namn, geometry: square(e, 6571000) });
    const trosso = await area('Mångfunktionell bebyggelse', 'Trossö', 512000); const torskors = await area('Verksamheter', 'Torskors', 512400); const norr = await area('Verksamheter', 'Norr', 512800);
    const bytes = await word.op(); await delivery.addFiles(meta.id, [new File([/** @type {any} */ (bytes)], 'Plantext.docx', { type: TYPE })]);
    await p.open(meta.id); await p.map(); await p.press('[data-plan-word-sections="Plantext.docx"]'); await p.until('[data-planword-dialog="sections"]', 'the dialog');
    assert.deepEqual([p.see('[data-planword-on="s0"]').checked, p.see('[data-planword-on="s1"]').checked, p.see('[data-planword-on="s4"]')], [false, true, null], 'a heading without text is not proposed, one with a bookmark has it already');
    // The wider proposal of the two for the industrial areas is left out.
    p.see('[data-planword-part="s3"] [data-planword-link="Verksamheter"]').click(); p.see('[data-planword-on="s1"]').click();
    assert.equal(p.see('[data-planword-count]').textContent, t('planword.count', { n: 2, links: 2 }));
    await p.press(p.named(t('planword.sections.make'), '.dm-dialog-actions'), 'Gör avsnitten');
    const copy = t('planword.sections.file', { name: 'Plantext' }) + '.docx';
    // The links are written one by one, and the whole is one step when the last is there.
    const now = await waitFor(async () => { const l = (await delivery.sectionsOf(meta.id)).filter((s) => s.dokument === copy); return D.require('data/recipes').undoLabel(meta.id) === t('planword.sections') && l.some((s) => s.objekt.length) ? l : null; }, 15000, 'the sections');
    const of = (name) => now.find((s) => s.avsnitt === name); const plan = D.require('data/plan');
    assert.deepEqual(of('op_stallningstagande_for_trosso').objekt.map(plan.normId), [plan.normId(trosso)]); assert.equal(of('op_stallningstagande_for_trosso').typ, edit.STATEMENT); assert.ok(of('op_stallningstagande_for_trosso').text.includes('fler våningar'));
    assert.deepEqual(of('op_verksamhetsomraden').objekt.map(plan.normId), [plan.normId(torskors)], 'the one named, not ' + norr); assert.ok(!of('op_trosso_hamnen') && of('Eget_avsnitt'), 'the one left out is no section');
    assert.deepEqual((await dsFiles.list(meta.id)).filter((f) => /docx$/.test(f.name)).map((f) => [f.name, f.kind]).sort(), [[copy, 'textdokument'], ['Plantext.docx', 'ovrigt']].sort());
    assert.ok(same(bytes, new Uint8Array((await dsFiles.read(meta.id, 'Plantext.docx', 'ovrigt')).bytes)), 'the original, byte for byte');
    await waitFor(() => p.all('.dm-center').some((x) => x.textContent.includes('Ställningstagande för Trossö')), 15000, 'the text beside the map');
    // A file read again keeps the original out of the sections.
    await delivery.relink(meta.id); const again = await delivery.sectionsOf(meta.id); assert.ok(!again.some((s) => s.dokument === 'Plantext.docx'), JSON.stringify(again.map((s) => [s.avsnitt, s.dokument])));
    assert.deepEqual(again.find((s) => s.avsnitt === 'op_verksamhetsomraden').objekt.map(plan.normId), [plan.normId(torskors)], 'the links the person chose stay');
  });

  part('takes the sections back in one step, and does them again', async (assert, p) => {
    const edit = D.require('data/plan-edit'); const delivery = D.require('data/plan-delivery'); const recipes = D.require('data/recipes'); const id = made.op;
    const words = async () => (await dsFiles.list(id)).filter((f) => /docx$/.test(f.name)).map((f) => [f.name, f.kind]).sort(); const copy = t('planword.sections.file', { name: 'Plantext' }) + '.docx';
    assert.equal(recipes.undoLabel(id), t('planword.sections')); const rows = (await datasets.get(id)).rowCount;
    await edit.undo(id);
    assert.deepEqual(await words(), [['Plantext.docx', 'textdokument']], 'the copy is gone and the original is the text again');
    assert.deepEqual((await datasets.get(id)).plan.leverans.filer.map((f) => [f.namn, f.roll]), [['Plantext.docx', 'textdokument']]);
    assert.ok(!(await delivery.sectionsOf(id)).some((s) => /^op_/.test(s.avsnitt) || s.objekt.length), 'the sections and their links too'); assert.equal((await datasets.get(id)).rowCount, rows, 'the areas stay');
    assert.ok(recipes.undoLabel(id) !== t('planword.sections'), 'one step');
    await edit.redo(id); assert.deepEqual(await words(), [[copy, 'textdokument'], ['Plantext.docx', 'ovrigt']].sort()); assert.equal((await delivery.sectionsOf(id)).filter((s) => s.objekt.length).length, 2, 'with the links');
    // What fails halfway leaves nothing behind.
    await assert.throws(() => recipes.together(id, 'x', async () => { await delivery.addFiles(id, [new File(['a'], 'halv.txt')]); throw new Error('halvvägs'); }), /halvvägs/);
    assert.ok(!(await dsFiles.list(id)).some((f) => f.name === 'halv.txt')); assert.equal(recipes.undoLabel(id), t('planword.sections'));
  });

  part('tags a planbeskrivning in a copy that reads back with its themes and motives', async (assert, p, at) => {
    const edit = D.require('data/plan-edit'); const catalog = D.require('data/plan-catalog');
    const meta = await D.require('data/plan-new').createDetailed({ name: 'Kvarteret Resan', beteckning: 'DP 2026:9', kommunkod: '1880', syfte: 'Bostäder' }); at.made.push(meta.id);
    await edit.addProvision(meta.id, { objekttyp: 'planomrade', geometry: square(512000, 6571000) }); const use = await edit.addProvision(meta.id, { objekttyp: 'anvandning', geometry: square(512000, 6571000), entry: await catalog.get('f9e056a6-cda8-4b92-a15d-dc70d61dfa36') });
    await p.open(meta.id); await p.map(); const bytes = await word.dp(); const kept = bytes.slice();
    await picking(new File([/** @type {any} */ (bytes)], 'Beskrivning.docx', { type: TYPE }), async () => { await p.press('[data-plan-word-tags]'); await p.until('[data-planword-dialog="tags"]', 'the dialog', 20000); });
    const motive = p.all('[data-planword-kind="motive"]'); assert.equal(motive.length, 1, 'the plan has one provision that the file has a motive for'); assert.ok(motive[0].textContent.includes(t('planword.about', { name: 'B Bostäder' })), motive[0].textContent);
    assert.ok(p.see('[data-planword-empty]'), 'what the plan needs and no section has'); assert.ok(!p.see('[data-planword-without]'), 'no provision is without a motive');
    // The heading that fits nowhere is given a place.
    const odd = p.all('[data-planword-part]').find((x) => x.textContent.includes('Något helt annat')); const key = odd.getAttribute('data-planword-part');
    await p.press(`[data-planword-open="${key}"]`); await p.choose(`[data-planword-part="${key}"] [data-planword-place]`, /Konsekvenser › Trafik/, 'a place'); assert.ok(p.see(`[data-planword-on="${key}"]`).checked, 'a place given is a choice made');
    p.saved.length = 0; await p.press(p.named(t('planword.tags.make'), '.dm-dialog-actions'), 'Spara'); const out = await waitFor(() => p.saved[0], 15000, 'the copy');
    assert.equal(out.name, t('planword.tags.file', { name: 'Beskrivning' }) + '.docx'); assert.ok(same(bytes, kept), 'the original is left');
    await D.ensure(['import']); const parsed = await D.require('io/importers/planbeskrivning').parse(new File([out.blob], out.name, { type: TYPE }));
    const back = parsed.rows.map((r) => Object.fromEntries(parsed.columns.map((c, i) => [c.name || c, r[i]]))); const at2 = (name) => back.find((r) => r.omfattning === name);
    assert.deepEqual([at2('Motiv_B').tema, at2('Motiv_B').text], ['Motiv till detaljplanens regleringar', 'Bostäder behövs nära stationen.']); const plan = D.require('data/plan'); assert.equal(plan.normId(at2('Motiv_B').planbestammelsereferens), plan.normId(use && use.objektid ? use.objektid : use));
    assert.deepEqual([at2('Buller').grupp, at2('Buller').undergrupp, at2('Trafik').tema], ['Hälsa och säkerhet', 'Omgivningsbuller', 'Konsekvenser']); assert.equal(at2('Något_helt_annat').grupp, 'Trafik');
    // The tagged copy is not tagged once more.
    await assert.throws(() => D.require('ui/bearbeta/plan-word').tagDescription(p.shell.ctx, meta.id, new File([out.blob], out.name)), new RegExp(t('planword.err.tagged').slice(0, 24)));
    assert.deepEqual(p.asked, [], 'nothing asked for or fetched');
  });
  end();
})();
