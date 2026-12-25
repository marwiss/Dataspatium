// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what a model's sheets say in their title block (P-954; data/title-block, `block` of data/model-drawings, ui/viz/drawing-block): the
 * logotype redrawn, the property's designation, who has drawn and who answers, on the drawings and the site plan, and the names left out of a
 * copy that is shared.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const h = D.require('ui/base').h;
  const PLAN = { kind: 'plan', storey: 'Plan 1' };
  const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } return v; };
  /** The fixture's house, its site with a designation. */
  async function withHouse(name, fn) {
    const datasets = D.require('data/datasets'); const text = D.require('tests/fixtures/drawing-house').ifcText({}).replace(/('Tomten',\$,\$,#\d+,\$,\$,\.ELEMENT\.,\$,\$,\$,)\$/, "$1'Provby 1:2'");
    const house = await D.require('io/import').run(new File([text], 'namnrutehus.ifc'), { format: 'model' }, null, name);
    try { const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); return await fn({ house, sheets, ds: await datasets.get(house.id) }); } finally { await datasets.remove(house.id).catch(() => {}); }
  }
  const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 50"><rect width="200" height="50" fill="#c00"/></svg>';

  test('title block P-954: a logotype is redrawn as a PNG no larger than the sheet needs, and nothing else is taken', async (assert) => {
    const blocks = await D.ensure(['kontrollera'], () => D.require('data/title-block'));
    const svg = await blocks.logoFrom(new File([SVG], 'logotyp.svg', { type: 'image/svg+xml' }));
    assert.ok(/^data:image\/png;base64,/.test(svg.href) && svg.w === 900 && svg.h === 225, 'an SVG by its view box: ' + [svg.w, svg.h]);
    const canvas = document.createElement('canvas'); canvas.width = 1200; canvas.height = 1200; canvas.getContext('2d').fillRect(0, 0, 1200, 1200);
    const png = await blocks.logoFrom(await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))); assert.deepEqual([png.w, png.h], [300, 300], 'made smaller');
    for (const bad of [new File(['no picture'], 'x.png', { type: 'image/png' }), { size: 9e6, type: 'image/png' }]) { let said = ''; try { await blocks.logoFrom(/** @type {any} */ (bad)); } catch (err) { said = String(err.message); } assert.ok([t('drawing.block.logo.bad'), t('drawing.block.logo.large')].includes(said), said); }
    assert.equal(blocks.normalise({ logo: { href: 'https://example.com/a.png', w: 10, h: 10 }, property: '  ' }), null, 'no address, and nothing empty');
    assert.equal(blocks.normalise({ logo: { href: 'data:image/svg+xml;base64,AAAA', w: 10, h: 10 } }), null);
    const def = D.require('data/model-drawings').normalise({ block: { property: ' Provby  1:1 ', drawn: 'Ritare', other: 1 } }, ['Plan 1']);
    assert.ok(def.drawings.length === 7 && JSON.stringify(def.block) === JSON.stringify({ property: 'Provby 1:1', drawn: 'Ritare' }), 'kept without drawings of its own: ' + JSON.stringify(def.block));
    // A site plan has its row of the property already.
    const rows = [{ text: 'A' }, { text: 'B' }, { text: 'Fastighet: …', at: 'property' }, { text: 'fil', at: 'file' }];
    assert.deepEqual(blocks.into(rows, { property: 'Provby 1:1', responsible: 'Svarande' }, 'Annan 1:9').map((r) => r.text), ['A', 'B', t('siteplan.property', { property: 'Provby 1:1' }), t('drawing.block.responsible.is', { name: 'Svarande' }), 'fil']);
  }, 60000);

  test('title block P-954: every sheet has it, with the model\'s own designation when none is written, in SVG, PDF and beside a schedule', async (assert) => {
    await withHouse('Namnrutehuset', async ({ house, ds, sheets }) => {
      const blocks = D.require('data/title-block'); const planSheet = D.require('viz/plan-sheet');
      const logo = await blocks.logoFrom(new File([SVG], 'logotyp.svg', { type: 'image/svg+xml' })); const drawings = [PLAN, { kind: 'section', id: 'A', axis: 'y', also: [{ kind: 'elevation', side: '-y' }] }, { kind: 'schedule' }];
      assert.equal(await blocks.propertyOf(house.id), 'Provby 1:2');
      const plain = (await sheets.sheetsOf(ds, { drawings })).sheets; for (const o of plain) { const page = planSheet.build(o).pages[0]; assert.ok(page.includes('Provby 1:2') && !page.includes('<image'), 'the model\'s'); }
      const block = { logo, property: 'Provby 1:1', drawn: 'Rita Ritare', responsible: 'Anna Ansvarig' }; const got = (await sheets.sheetsOf(ds, { drawings, block })).sheets; assert.equal(got.length, 3);
      for (const o of got) {
        const built = planSheet.build(o); const page = built.pages[0]; const doc = new DOMParser().parseFromString(page, 'image/svg+xml');
        for (const word of ['Provby 1:1', t('drawing.block.drawn.is', { name: 'Rita Ritare' }), t('drawing.block.responsible.is', { name: 'Anna Ansvarig' })]) assert.ok(page.includes(word), word);
        assert.ok(!page.includes('Provby 1:2'), 'what is written goes before the model\'s');
        const image = doc.querySelector('image'); const at = ['x', 'y', 'width', 'height'].map((k) => Number(image.getAttribute(k)));
        assert.ok(at[2] === 64 && at[3] === 16 && at[0] >= built.width - 126 && at[1] + at[3] < built.height - 10, 'the logotype in the block, its shape kept: ' + at);
        const below = Array.from(doc.querySelectorAll('text')).filter((x) => /** @type {any} */ (x).textContent === o.site.title[1].text).map((x) => Number(x.getAttribute('y')));
        assert.ok(below.every((y) => y > at[1] + at[3]), 'over the first line: ' + below);
        assert.ok((await planSheet.toPdf(built)).size > 1000);
      }
    });
    return 'ok';
  }, 240000);

  test('title block P-954: the form keeps it for every sheet, offers the last logotype, and a shared copy can leave the names out', async (assert) => {
    const idb = D.require('platform/storage/idb'); const files = D.require('platform/files'); const { pick } = files; const was = await idb.getSetting('drawing.logo', null);
    try {
      await idb.setSetting('drawing.logo', null);
      await withHouse('Namnruteformuläret', async ({ house }) => {
        const store = D.require('data/model-drawings'); const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); await store.write(house.id, { drawings: [PLAN, { kind: 'elevation', side: '-y' }] });
        const host = h('div', { style: { position: 'fixed', left: '0', top: '0', width: '600px', maxHeight: '100vh', overflow: 'auto', zIndex: '9999', background: 'var(--dm-surface)' } }); const form = formMod.create(house.id, { index: 0 }, {}); host.append(form.preview, form.side); document.body.append(host);
        const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`)); const block = async () => (await store.read(house.id)).block || {};
        try {
          await waitFor(() => find('block-property') && find('block-property').getAttribute('placeholder') === 'Provby 1:2', 'the model\'s own'); find('section="block"').open = true; assert.ok(!find('block-last'), 'no logotype yet');
          for (const [key, v] of [['drawn', 'Rita Ritare'], ['responsible', 'Anna Ansvarig']]) { const el = find('block-' + key); el.value = v; el.dispatchEvent(new Event('change')); }
          files.pick = async () => [new File([SVG], 'logotyp.svg', { type: 'image/svg+xml' })]; find('block-pick').click();
          await waitFor(() => find('block-logo'), 'the logotype shown'); assert.ok(find('section="block"').open, 'the section stays open');
          await waitFor(async () => { const b = await block(); return b.logo && b.drawn === 'Rita Ritare' && b.responsible === 'Anna Ansvarig'; }, 'kept');
          find('block-remove').click(); await waitFor(async () => !(await block()).logo && find('block-last'), 'taken away'); find('block-last').click(); await waitFor(async () => (await block()).logo, 'the last again');
        } finally { form.dispose(); host.remove(); }
        const scan = await D.ensure(['dela'], () => D.require('data/share-scan')); const datasets = D.require('data/datasets');
        const part = (await scan.inspect(house.id)).parts.find((p) => p.id === 'signers'); assert.deepEqual([part.names, part.start], [['Rita Ritare', 'Anna Ansvarig'], 'keep']);
        for (const [tr, names] of /** @type {Array<[any, any]>} */ ([[undefined, 'Rita Ritare'], [{ signers: true }, undefined]])) {
          const copy = await datasets.importBytes(await scan.copy(house.id, tr), { name: 'Kopia' });
          try { const b = (await store.read(copy.id)).block; assert.ok(b.logo && b.drawn === names && b.responsible === (names && 'Anna Ansvarig'), JSON.stringify(Object.keys(b))); } finally { await datasets.remove(copy.id); }
        }
      });
    } finally { files.pick = pick; await idb.setSetting('drawing.logo', was); }
    return 'ok';
  }, 240000);
})();
