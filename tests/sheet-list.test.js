// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what makes a large model's description quick (P-1145): how far the elements reach in a view (viz/mesh-bounds), the sheet list
 * that says the scales and papers the drawn sheets have without drawing them (viz/model-sheets listOf), and the first preview, which
 * tells how far it has come and can be stopped (docgen/model-description, ui/docs/document-panel). No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets'); const importer = D.require('io/import');
  const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } return v; };
  const house = (o, name) => importer.run(new File([D.require('tests/fixtures/drawing-house').ifcText(o)], 'hus.ifc'), { format: 'model' }, null, name);

  test('sheet list P-1145: the box of elements in a view is their corners\' own, also turned, and what stands clear of a cut is passed', async (assert) => {
    const b = await D.ensure(['kontrollera'], () => D.require('viz/mesh-bounds')); const faces = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
    const positions = []; const index = []; const byElement = new Map(); const stats = new Map(); let seed = 1; const any = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let e = 1; e <= 40; e++) {
      const at = [any() * 20, any() * 20, any() * 9]; const size = [any() * 4 + 0.1, any() * 4 + 0.1, any() * 3 + 0.1]; const a = any() * 3; const first = positions.length / 3; const own = [];
      for (const [x, y, z] of [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]) own.push([at[0] + x * size[0] * Math.cos(a) - y * size[1] * Math.sin(a), at[1] + x * size[0] * Math.sin(a) + y * size[1] * Math.cos(a), at[2] + z * size[2]]);
      byElement.set(e, [0, index.length, 36]); index.push(...faces.map((i) => i + first)); positions.push(...own.flat()); stats.set(e, { min: [0, 1, 2].map((k) => Math.min(...own.map((p) => p[k]))), max: [0, 1, 2].map((k) => Math.max(...own.map((p) => p[k]))) });
    }
    const plain = { batches: [{ positions: Float32Array.from(positions), index: Uint32Array.from(index) }], byElement }; const known = Object.assign({ stats }, plain); const ids = Array.from(byElement.keys());
    for (const angle of [0, 0.4, 2]) {
      const at = (x, y, z) => [x * Math.cos(angle) + y * Math.sin(angle), z, y * Math.cos(angle) - x * Math.sin(angle)];
      const [slow, quick] = [await b.boxOf(plain, ids, at), await b.boxOf(known, ids, at)]; assert.ok(slow && slow[2] > slow[0] && JSON.stringify(slow) === JSON.stringify(quick), JSON.stringify([slow, quick]));
      const cut = D.require('data/photo-plans').sectionOf; for (const id of ids) if (!b.meets(known, id, at, 5)) assert.equal(cut(plain, [id], 5, at, true).segments.length, 0, 'nothing is cut of ' + id);
      assert.ok(ids.some((id) => !b.meets(known, id, at, 5)) && ids.every((id) => b.meets(plain, id, at, 5)), 'some are passed, and none that nothing is known of');
    }
    assert.deepEqual([await b.boxOf(known, [], (...p) => p), await b.boxOf(known, [99], (...p) => p)], [null, null]);
    assert.deepEqual((await b.boxOf(plain, [1, 2], (x, y, z) => [x, z, y], (edges) => edges.map((v, i) => (i % 2 ? Math.max(v, 3) : v))))[1] >= 3, true, 'what the ground hides is left out');
    return 'ok';
  });

  test('sheet list P-1145: the scales and papers are those of the drawn sheets, for every kind of drawing, and nothing is drawn to know them', async (assert) => {
    const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const hidden = D.require('data/hidden-lines'); const { run } = hidden; const made = [];
    const PLAN = { kind: 'plan', storey: 'Plan 1' }; const SIDES = ['-y', '+x', '+y', '-x'].map((side) => ({ kind: 'elevation', side })); const A = { kind: 'section', id: 'A', axis: 'y' }; const B = { kind: 'section', id: 'B', axis: 'x', at: 3 };
    try {
      const f = D.require('tests/fixtures/small-ifc').start({ name: 'granne.ifc' }); f.contain(f.storeys[0], [f.add(`IFCBUILDINGELEMENTPROXY('${f.G()}',$,'Bod',$,$,#${f.place(33.5, 4)},#${f.box(3, 3, 2.5)},$,$)`)]); const shed = await importer.run(f.file(), { format: 'model' }, null, 'Listans granne'); made.push(shed.id);
      for (const [name, options, more] of /** @type {Array<[string, any, any[]]>} */ ([
        ['Slätt', { arc: true, gridAt: 0 }, [{ ...PLAN, measures: 'both' }, { ...PLAN, paper: 'A4', orientation: 'portrait' }, { ...PLAN, paper: 'A1' }, { ...PLAN, scale: 200 }, { ...PLAN, text: 'large', grid: false }, { ...A, detail: { id: '1' }, crop: [1, 0, 4, 2] }, { kind: 'ceiling', storey: 'Plan 1' }]],
        ['Sadeltak och mark', { gable: true }, [{ ...PLAN, also: [SIDES[0], A, { kind: 'view3d', from: 'sw' }] }, { ...SIDES[1], also: [SIDES[2]], paper: 'A2' }, { ...PLAN, linked: { [shed.id]: 'full' } }, { ...SIDES[0], linked: { [shed.id]: 'full' } }]],
        ['På sned', { turn: 25, gable: true }, [{ ...PLAN, turn: 'building' }, ...SIDES.map((x) => ({ ...x, turn: 'building' })), { ...A, turn: 'building' }]],
      ])) {
        const ds = await house(options, 'Listans ' + name); made.push(ds.id); await D.require('data/model-links').write(ds.id, [shed.id]); const def = { drawings: [PLAN, { kind: 'plan', storey: 'Tak' }, A, B, ...SIDES, ...more] };
        const linked = def.drawings.filter((d) => d.linked && d.kind !== 'plan').length; let drawn = 0; hidden.run = (...args) => { drawn++; return run(.../** @type {[any, any, any, any, any]} */ (args)); };
        const shares = []; const list = await sheets.listOf(ds, def, { onProgress: (x) => shares.push(x) }); assert.ok(drawn <= linked, 'hidden lines only with linked files: ' + drawn); hidden.run = run;
        const got = await sheets.sheetsOf(ds, def); const own = got.sheets.map((o) => [o.cells ? o.scales.map((s) => `1:${s}`).join(', ') : `1:${o.scale}`, o.paper || 'A3']);
        assert.deepEqual(list.rows.map((r) => [r[3], r[4]]), own, name); assert.equal(own.length, def.drawings.length); assert.ok(shares.length === def.drawings.length && shares[shares.length - 1] === 1, JSON.stringify(shares));
        const stop = new AbortController(); stop.abort(); let said = ''; try { await sheets.listOf(ds, def, { signal: stop.signal }); } catch (err) { said = err.name; } assert.equal(said, 'AbortError');
      }
    } finally { hidden.run = run; for (const id of made) await datasets.remove(id); }
    return 'ok';
  }, 300000);

  test('sheet list P-1771: the sheets that the texts of a drawing go on to are in the list, last and numbered as they are printed', async (assert) => {
    const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const hidden = D.require('data/hidden-lines'); const { run } = hidden; const ds = await house({}, 'Listans fortsättning'); let drawn = 0;
    const plan = { kind: 'plan', storey: 'Plan 1' }; const rows = Array.from({ length: 50 }, (_v, i) => ({ revision: 'R' + (i + 1), date: '2026-01-02', text: `Ändring ${i + 1} av väggar, dörrar och fönster efter granskningen` }));
    try {
      const def = { drawings: [{ ...plan, revisions: { rows } }, { kind: 'section', id: 'A', axis: 'y' }, plan] };
      hidden.run = (...args) => { drawn++; return run(.../** @type {[any, any, any, any, any]} */ (args)); };
      const list = await sheets.listOf(ds, def, { nameOf: (d) => d.kind }); hidden.run = run; assert.equal(drawn, 0, 'nothing beyond the cut is drawn to count them');
      const pages = (await D.require('viz/sheet-numbers').build(await sheets.sheetsOf(ds, def))).flatMap((b) => b.pages); assert.ok(pages.length > 3, 'the revisions go on: ' + pages.length);
      assert.deepEqual(list.rows.map((r) => r[0]), pages.map((_p, i) => i + 1)); assert.deepEqual(list.rows.slice(0, 3).map((r) => r[1]), ['plan', 'section', 'plan']);
      for (const r of list.rows.slice(3)) assert.deepEqual([r[1], ...r.slice(2)], [t('drawing.list.goeson', { name: 'plan', n: 1 }), ...list.rows[0].slice(2)]);
    } finally { hidden.run = run; await datasets.remove(ds.id); }
    return 'ok';
  }, 120000);

  test('sheet list P-1145: the description tells how far it has come, and one that waits stops without stopping another', async (assert) => {
    await D.ensure(['kontrollera']); await D.ensure(['docgen']); const description = D.require('docgen/model-description'); const sheets = D.require('viz/model-sheets'); const { partViewsOf } = sheets; const ds = await house({}, 'Avbrytbar');
    try {
      let go = () => {}; let started = 0; sheets.partViewsOf = async (/** @type {any} */ m) => { started++; await new Promise((r) => { go = () => r(null); }); return partViewsOf(m); };
      const stop = new AbortController(); const shares = []; const caught = (p) => p.then(() => '', (err) => err.name);
      const first = caught(description.context(ds.id, { signal: stop.signal })); const second = description.context(ds.id, { onProgress: (x) => shares.push(x) });
      await waitFor(() => started, 'the work'); await new Promise((r) => setTimeout(r, 300)); stop.abort(); assert.equal(await first, 'AbortError'); go();
      const got = await second; assert.equal(started, 1, 'they waited for the same work'); assert.ok(got.har_vyer && got.ritningar.rader.length > 0 && got._images.every((x) => x.png.byteLength > 1000), 'the other got its pictures');
      assert.ok(shares.length > 3 && shares.every((x, i) => !i || x >= shares[i - 1]) && Math.abs(shares[shares.length - 1] - 1) < 1e-9, JSON.stringify(shares));
      // Alone and stopped: the work ends, and the next begins anew.
      await D.require('data/model-drawings').write(ds.id, { drawings: [{ kind: 'plan', storey: 'Plan 1' }] });
      const alone = new AbortController(); const third = caught(description.context(ds.id, { signal: alone.signal })); await waitFor(() => started === 2, 'the work anew'); alone.abort(); assert.equal(await third, 'AbortError'); go();
      const fourth = description.context(ds.id); await waitFor(() => started === 3, 'begun again'); go(); assert.equal((await fourth).ritningar.rader.length, 1);
    } finally { sheets.partViewsOf = partViewsOf; await datasets.remove(ds.id); }
    return 'ok';
  }, 240000);

  test('sheet list P-1145: the preview shows how far it has come after a second, and Avbryt stops it until it is asked for again', async (assert) => {
    await D.ensure(['exportera']); await D.ensure(['docgen']); const generate = D.require('docgen/generate'); const { preview } = generate; const { h } = D.require('ui/base'); const table = { id: 'x', name: 'Huset' }; let calls = 0;
    const panel = D.require('ui/docs/document-panel').create({ store: { get: () => ({ datasets: [table], selectedId: table.id }) }, shell: { log() {} } }); document.body.append(panel.el); const find = (name) => /** @type {any} */ (panel.el.querySelector(`[data-doc-${name}]`));
    try {
      generate.preview = (doc, _id, o) => { if (!doc.context) return Promise.resolve({ el: h('p', { text: 'Annan mall' }) }); calls++; if (calls > 1) return Promise.resolve({ el: h('p', { text: 'Klar' }) }); o.onProgress(0.4); return new Promise((_r, reject) => o.signal.addEventListener('abort', () => reject(new Error('stopped')))); };
      await waitFor(() => panel.state.doc, 'the templates'); panel.choose('builtin-modellbeskrivning'); await waitFor(() => find('progress'), 'how far it has come'); assert.equal(find('progress').getAttribute('value'), '40'); assert.equal(find('stop').querySelector('button').getAttribute('data-tip'), t('doc.preview.stop.tip'));
      (find('stop').querySelector('button') || find('stop')).click(); const again = await waitFor(() => find('again'), 'asked again'); assert.ok(panel.el.textContent.includes(t('doc.preview.stopped')) && !panel.el.querySelector('.dm-error')); assert.equal(calls, 1);
      (again.querySelector('button') || again).click(); await waitFor(() => /Klar/.test(panel.el.querySelector('.dm-doc-preview').textContent), 'the preview');
    } finally { generate.preview = preview; panel.destroy(); panel.el.remove(); }
    return 'ok';
  }, 120000);
})();
