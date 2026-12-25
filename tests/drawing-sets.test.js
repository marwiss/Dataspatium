// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the view templates and the print sets of a model's drawings (P-433; data/drawing-templates, viz/drawing-set,
 * ui/viz/drawing-sets): what a template takes with it and what it leaves, a set that follows its drawings, and in the page, on the house of
 * tests/fixtures/drawing-house, the settings of a plan given to the sections and a set out as one PDF and as a ZIP.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const h = D.require('ui/base').h;
  const templates = D.require('data/drawing-templates');
  const drawings = D.require('data/model-drawings');

  test('drawing sets: a template gives only the chosen groups, puts back what it lacks and passes over what a kind does not have', async (assert) => {
    const plan = { kind: 'plan', storey: 'Plan 1', cut: 1, depth: 2, paper: 'A2', scale: 50, measures: 'rooms', labels: 'Tag', colours: 'zone', crop: [0, 0, 5, 5], notes: [{ text: 'x', at: [1, 1] }], document: 'A-1' };
    const section = { kind: 'section', id: 'A', axis: 'y', depth: 4, text: 5, orientation: 'portrait', document: 'A-2' };
    const sheet = templates.from(plan, ['sheet'], 'Bygglov');
    assert.deepEqual(sheet.values, { paper: 'A2', scale: 50 });
    assert.equal(templates.apply(sheet, section), true);
    assert.deepEqual(section, { kind: 'section', id: 'A', axis: 'y', depth: 4, document: 'A-2', paper: 'A2', scale: 50 }, 'the text height and the orientation put back');
    assert.equal(templates.apply(templates.from(plan, ['cut']), section), false, 'a plan\'s depth is not a section\'s');
    const other = { kind: 'plan', storey: 'Plan 2', above: 1 };
    templates.apply(templates.from(plan, ['cut', 'content']), other);
    assert.deepEqual(other, { kind: 'plan', storey: 'Plan 2', cut: 1, depth: 2, measures: 'rooms', labels: 'Tag', colours: 'zone' }, 'its storey its own, no texts, area or document');
    const ceiling = { kind: 'ceiling', storey: 'Plan 1' };
    templates.apply(templates.from(section, ['content']), plan);
    assert.deepEqual([plan.labels, plan.colours], ['Tag', 'zone'], 'what a section cannot say is left');
    assert.equal(templates.apply(sheet, { kind: 'schedule' }), false);
    templates.apply(templates.from(plan, ['content']), ceiling);
    assert.deepEqual(ceiling, { kind: 'ceiling', storey: 'Plan 1', measures: 'rooms' });
    return 'ok';
  });

  test('drawing sets: a set follows its drawings, and is kept with the definition', async (assert) => {
    const list = [{ kind: 'plan', storey: 'A' }, { kind: 'plan', storey: 'B' }, { kind: 'schedule' }];
    templates.member(list[1], 'Bygglov', true); templates.member(list[2], 'Bygglov', true); templates.member(list[1], 'Bygglov', true); templates.member(list[1], 'Rivning', true);
    list.unshift({ kind: 'elevation', side: '-y' });
    const kept = drawings.normalise({ drawings: list }).drawings;
    assert.deepEqual(Array.from(templates.setsOf(kept)), [['Bygglov', [2, 3]], ['Rivning', [2]]]);
    templates.member(kept[2], 'Bygglov', false); templates.member(kept[2], 'Rivning', false);
    assert.ok(!('sets' in kept[2]), 'nothing left behind');
    return 'ok';
  });

  test('drawing sets: in the form a plan\'s settings go to a section, a template is kept, and a set comes out as PDF and as ZIP', async (assert) => {
    const datasets = D.require('data/datasets'); const files = D.require('platform/files'); const overlays = D.require('ui/overlays');
    const waitFor = async (fn, ms, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } return v; };
    const house = await D.require('io/import').run(D.require('tests/fixtures/drawing-house').ifcFile({}), { format: 'model' }, null, 'Setthuset');
    const before = await templates.list();
    const download = files.download; const prompt = overlays.dialog.prompt; const confirm = overlays.dialog.confirm; const got = []; const asked = [];
    files.download = (blob, name) => { got.push({ blob, name }); };
    const host = h('div', { style: { position: 'fixed', left: '0', top: '0', width: '600px', zIndex: '9999' } });
    const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form'));
    const form = formMod.create(house.id, { index: 0 }, {});
    host.append(form.preview, form.side); document.body.append(host);
    try {
      const find = (sel) => /** @type {any} */ (host.querySelector(sel));
      const read = async () => (await drawings.read(house.id)).drawings;
      await waitFor(() => find('[data-drawing-section="template"]'), 60000, 'the form');
      const all = await read();
      const section = all.findIndex((d) => d.kind === 'section');
      const scale = find('[data-drawing-scale]'); scale.value = '200'; scale.dispatchEvent(new Event('change'));
      const tick = (sel) => { const el = find(sel); el.checked = true; el.dispatchEvent(new Event('change')); };
      assert.ok(find('[data-drawing-template-use]').disabled, 'nothing chosen yet');
      tick(`[data-drawing-template-to="${section}"]`);
      find('[data-drawing-template-use]').click();
      await waitFor(async () => (await read())[section].scale === 200, 30000, 'the section at 1:200');
      overlays.dialog.prompt = async () => 'Provmall 1:200';
      find('[data-drawing-template-save]').click();
      await waitFor(async () => (await templates.list()).some((x) => x.name === 'Provmall 1:200' && x.values.scale === 200), 30000, 'the template kept');
      await waitFor(() => find('[data-drawing-template-remove]'), 30000, 'the template chosen');
      overlays.dialog.confirm = async (text) => { asked.push(text); return asked.length > 1; };
      find('[data-drawing-template-remove]').click();
      await waitFor(() => asked.length === 1, 5000, 'the question');
      assert.ok(asked[0].includes('Provmall 1:200') && (await templates.list()).some((x) => x.name === 'Provmall 1:200'), 'kept when the answer is no');
      find('[data-drawing-template-remove]').click();
      await waitFor(async () => !(await templates.list()).some((x) => x.name === 'Provmall 1:200'), 30000, 'the template removed');
      overlays.dialog.prompt = async () => 'Bygglov';
      find('[data-drawing-set-new]').click();
      await waitFor(() => find('[data-drawing-set-member="0"]'), 30000, 'the set');
      assert.ok(find('[data-drawing-set-pdf]').disabled, 'an empty set has no file');
      tick('[data-drawing-set-member="0"]'); tick(`[data-drawing-set-member="${section}"]`);
      await waitFor(async () => (await read()).filter((d) => (d.sets || []).includes('Bygglov')).length === 2, 30000, 'the set kept');
      find('[data-drawing-set-pdf]').click();
      await waitFor(() => got.length === 1, 120000, 'the PDF');
      const pdf = new TextDecoder('latin1').decode(await got[0].blob.arrayBuffer());
      assert.ok(/\.pdf$/.test(got[0].name) && (pdf.match(/\/Type\s*\/Page\b(?!s)/g) || []).length === 2, 'two pages in ' + got[0].name);
      await waitFor(() => !find('[data-drawing-set-zip]').disabled, 30000, 'ready again');
      find('[data-drawing-set-zip]').click();
      await waitFor(() => got.length === 2, 120000, 'the ZIP');
      const names = (await D.require('platform/storage/zip').listZip(got[1].blob)).map((x) => x.name);
      assert.ok(names.length === 2 && names[0].startsWith('01') && names[1].startsWith(String(section + 1).padStart(2, '0')), 'each by its own sheet number: ' + names.join(', '));
      return 'ok';
    } finally {
      files.download = download; overlays.dialog.prompt = prompt; overlays.dialog.confirm = confirm; form.dispose(); host.remove();
      for (const x of await templates.list()) if (!before.some((b) => b.name === x.name)) await templates.remove(x.name);
      await datasets.remove(house.id).catch(() => {});
    }
  }, 300000);
})();
