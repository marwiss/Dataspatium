// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Remarks on the plan of a storey as large as the phone gets (P-2548): 5 000 elements and 40 000 lines. How large the form is and how
 * long the phone takes to open it, draw it and answer a press, written to the run's log (`anm: …`), and that a model with more says so in
 * plain words. The model itself, with more elements than the limit, is only made when this file is asked for by name
 * ([files=plan-remarks-large]), since it takes its time.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = (text) => console.log('DATASPATIUM-LOG: anm: ' + text);
  const ASKED = /[?&]files=[^&]*plan-remarks-large/.test(location.search);
  const mb = (n) => (n / 1e6).toFixed(2) + ' MB';
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(5); } }
  /** The time of a piece of work, and the longest the page stood still in it. @returns {Promise<{out: any, ms: number}>} */
  async function timed(label, work) {
    let last = performance.now(); let longest = 0; let on = true;
    const tick = () => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; if (on) setTimeout(tick, 0); }; tick();
    const t0 = performance.now(); let out; let ms = 0;
    try { out = await work(); ms = performance.now() - t0; await wait(0); await wait(0); } finally { on = false; }
    log(`${label}: ${Math.round(ms)} ms, the page still for at most ${Math.round(longest)} ms`);
    return { out, ms };
  }

  test('plan remarks: a storey at the limits, 5 000 elements and 40 000 lines, opens and answers on the phone', async (assert) => {
    await D.ensure(['mobile', 'kontrollera']);
    const mobile = D.require('mobile/app'); const idb = D.require('platform/storage/idb'); const remarks = D.require('data/plan-remarks'); const { MAX_ELEMENTS, MAX_SEGMENTS } = D.require('data/remark-form');
    const SIDE = 50; const elements = []; const rooms = []; const cm = (v) => Math.round(v * 100) / 100;
    for (let i = 0; i < MAX_ELEMENTS; i++) {
      const x = (i % 100) * 2; const y = Math.floor(i / 100) * 2; const b = [x, y, x + 1.6, y + 0.2];
      // Each side in two, as a triangulated wall is cut: eight lines.
      const l = remarks.boxLines(b); const parts = []; for (let k = 0; k < l.length; k += 4) { const m = [cm((l[k] + l[k + 2]) / 2 + 0.01), cm((l[k + 1] + l[k + 3]) / 2)]; parts.push(l[k], l[k + 1], ...m, ...m, l[k + 2], l[k + 3]); }
      elements.push({ g: ('0Stor' + String(i).padStart(17, '0')), t: 'IfcWall', n: 'Innervägg ' + (i + 1), b, l: parts });
    }
    for (let i = 0; i < 200; i++) { const x = (i % 20) * 10; const y = Math.floor(i / 20) * 10 + 0.3; rooms.push({ g: ('0Rum' + String(i).padStart(18, '0')), n: 'Rum ' + i, tris: [x, y, x + 9, y, x + 9, y + 9, x, y, x + 9, y + 9, x, y + 9], outline: remarks.boxLines([x, y, x + 9, y + 9]) }); }
    const segments = elements.reduce((n, e) => n + e.l.length / 4, 0); assert.ok(elements.length === MAX_ELEMENTS && segments === MAX_SEGMENTS, `${elements.length} ${segments}`);
    const storey = { name: 'Plan 1', guid: '0Plan'.padEnd(22, '0'), floor: 0, box: [0, 0, 200, 2 * SIDE], elements, rooms };
    const form = { id: 'anm-stor', title: 'Stort hus', datasetId: '', datasetName: '', position: 'off', photo: 'optional', maxPhotos: 5, photoMaxSide: 1500, rules: [], leftToComputer: [],
      fields: [{ name: 'anmarkning', type: 'text', label: 'Anmärkning', long: true, required: true, options: [] }], remarks: { modelId: 'm', name: 'Stort hus', header: [], plans: { version: 1, cut: 1.2, short: false, storeys: [storey] } } };
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:360px; height:740px; overflow:auto; z-index:5; background:white'; document.body.appendChild(root); let app = null;
    try {
      const pack = (await timed('pack the form', () => D.require('data/field-form').packForm(form))).out; log(`the form: ${mb(pack.blob.size)} packed, ${mb(JSON.stringify(form).length)} as text`);
      app = await mobile.start(root, { hash: '' });
      await timed('take the form in on the phone', async () => { const kept = await mobile.keep(pack.blob, pack.name, 'Datorn'); app.state.bundles = await mobile.listBundles(); await app.field.adopt(kept); });
      const plan = () => root.querySelector('svg[data-remark-plan]'); const painted = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      const open = await timed('open the form until the plan is drawn', async () => { const b = (await mobile.listBundles()).find((x) => x.kind === 'form' && x.form.id === form.id); await app.field.open(b); await waitFor(plan, 30000, 'the plan'); await painted(); });
      const zoom = await timed('make the plan larger', async () => { app.field.remark.zoom(1.6); await painted(); });
      const press = await timed('press on a wall until the remark is there', async () => { await app.field.remark.press(3, 0.1, 0.3); await waitFor(() => app.state.screen === 'fieldrow' && plan(), 30000, 'the remark'); await painted(); });
      assert.equal(app.field.edit.place.guid, elements[1].g);
      const again = await timed('move the place', async () => { await app.field.remark.press(5, 0.1, 0.3); await painted(); });
      const picture = await timed('the plan\'s picture for the file', () => remarks.pictureOf(storey, app.field.edit.place)); log(`the picture: ${mb(picture.out.bytes.length)}`);
      assert.ok(pack.blob.size < 5e6, 'small enough to send: ' + mb(pack.blob.size));
      for (const [name, x, most] of /** @type {Array<[string, any, number]>} */ ([['open', open, 10000], ['zoom', zoom, 3000], ['press', press, 5000], ['move', again, 3000], ['picture', picture, 5000]])) assert.ok(x.ms < most, `${name}: ${Math.round(x.ms)} ms`);
      return 'ok';
    } finally {
      if (app) { await idb.setSetting('mobile.field.rows.' + form.id, []); await idb.setSetting('mobile.field.draft.' + form.id, null); app.destroy(); for (const b of await mobile.listBundles()) await mobile.removeBundle(b.id); }
      root.remove();
    }
  }, 120000);

  test('plan remarks: a storey over the limits is told of in plain words, with how much is left out', async (assert) => {
    await D.ensure(['kontrollera']); const remarkForm = D.require('data/remark-form');
    const said = remarkForm.overOf({ storeys: [{ name: 'Plan 1' }, { name: 'Plan 2', over: { total: 6200, left: 1200, boxed: 0 } }, { name: 'Plan 3', over: { total: 4000, left: 0, boxed: 1 } }] });
    assert.ok(said.length === 2 && said[0].includes('Plan 2') && /1.200/.test(said[0]) && /5.000/.test(said[0]) && said[1].includes('Plan 3') && /40.000/.test(said[1]), said.join(' | '));
    if (!ASKED) return 'the model is measured with [files=plan-remarks-large]';
    const datasets = D.require('data/datasets'); const MANY = 5200; let model = null; const before = new Set((await datasets.list('all')).map((d) => d.id));
    try {
      const m = D.require('tests/fixtures/small-ifc').start({ name: 'stor.ifc', storeys: ['Plan 1', 'Plan 2'] }); const items = [];
      for (let i = 0; i < MANY; i++) items.push(m.add(`IFCWALL('${m.G()}',$,'Vägg ${i}',$,$,#${m.place((i % 100) * 2 + 1, Math.floor(i / 100) * 2, 0)},#${m.box(1.6, 0.2, 2.5)},$,$)`));
      m.contain(m.storeys[0], items); m.contain(m.storeys[1], [m.add(`IFCWALL('${m.G()}',$,'Uppe',$,$,#${m.place(3, 0, 3)},#${m.box(6, 0.2, 2.5)},$,$)`)]);
      const file = m.file(); log(`the model: ${MANY} walls on a storey, ${mb(file.size)}`);
      model = (await timed('read the model in', () => D.require('io/import').run(file, {}, null, 'Stora huset'))).out;
      const plans = (await timed('the storeys\' plans on the computer', () => remarkForm.plansOf(model))).out; const [one, two] = plans.storeys;
      log(`the plans: ${one.elements.length} elements, ${one.elements.reduce((n, e) => n + (e.l ? e.l.length / 4 : 0), 0)} lines, ${one.elements.filter((e) => !e.l).length} as boxes`);
      assert.ok(plans.short && one.elements.length === remarkForm.MAX_ELEMENTS && one.over.total === MANY && one.over.left === MANY - remarkForm.MAX_ELEMENTS && !two.over, JSON.stringify([one.over, two.over]));
      const words = remarkForm.overOf(plans); log(words.join(' ')); assert.ok(words[0].includes('Plan 1') && !words.join().includes('Plan 2'), words.join(' | '));
      const { pack } = (await timed('the form and its package', () => remarkForm.formOf(model, plans))).out; log(`the model's form: ${mb(pack.blob.size)}`);
      return words.join(' ');
    } finally { for (const d of await datasets.list('all')) if (!before.has(d.id)) await datasets.remove(d.id).catch(() => {}); }
  }, 300000);
})();
