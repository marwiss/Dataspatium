// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the remarks put straight on the plan on the phone (proposal 401, P-2548): what a press is about, the form with the storeys'
 * elements from a made-up model, and the phone's flow in a frame of 360 px with touch: a press on a wall begins a remark about it by
 * GlobalId, the plan is made larger with two fingers and moved with one without placing anything, a photo and the words, and the BCF
 * file after the review: the wall as its component, the photo without its EXIF, the phone number masked. Nothing goes to the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const exif = D.require('data/exif');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  /** A house of 6 × 4 m on two storeys, with a washbasin under the cut, a floor and a kitchen. */
  function house() {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'anm.ifc', storeys: ['Plan 1', 'Plan 2'] }); const guids = {};
    const el = (cls, name, at, size, tail = ',$,$') => { const g = m.G(); guids[name] = g; return m.add(`${cls}('${g}',$,'${name}',$,$,#${m.place(...at)},#${m.box(...size)}${tail})`); };
    const items = [el('IFCWALL', 'Söder', [3, 0.1, 0], [6, 0.2, 2.5]), el('IFCWALL', 'Norr', [3, 3.9, 0], [6, 0.2, 2.5]), el('IFCWALL', 'Väster', [0.1, 2, 0], [0.2, 3.6, 2.5]), el('IFCWALL', 'Öster', [5.9, 2, 0], [0.2, 3.6, 2.5]),
      el('IFCFURNITURE', 'Tvättställ', [0.5, 2, 0], [0.5, 0.5, 0.9]), el('IFCSLAB', 'Golv', [3, 2, -0.2], [6, 4, 0.2])];
    m.contain(m.storeys[0], items);
    m.aggregate(m.storeys[0], [el('IFCSPACE', '101', [3, 2, 0], [5.6, 3.6, 2.5], ",'Kök',.ELEMENT.,.INTERNAL.,$")]);
    m.contain(m.storeys[1], [el('IFCWALL', 'Uppe', [3, 0.1, 3], [6, 0.2, 2.5])]);
    return { file: m.file(), guids };
  }
  /** A JPEG with its time and lens in EXIF. */
  async function photoFile() {
    const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 300;
    const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); g.fillStyle = 'tan'; g.fillRect(0, 0, 400, 300);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    return new File([exif.insertApp1(new Uint8Array(await blob.arrayBuffer()), exif.buildApp1({ dateTimeOriginal: '2026-05-03T10:15:00', focalLength35: 26 }))], 'IMG_1.jpg', { type: 'image/jpeg' });
  }

  test('plan remarks: a press is about what it hits, then what stands there, then the room, and the storey can always be chosen', async (assert) => {
    const r = D.require('data/plan-remarks');
    const box = (x0, y0, x1, y1) => ({ b: [x0, y0, x1, y1], l: r.boxLines([x0, y0, x1, y1]) });
    const storey = { name: 'Plan 1', guid: 'S'.repeat(22), floor: 0, box: [0, 0, 6, 4], elements: [Object.assign({ g: 'vagg', t: 'IfcWall', n: 'Vägg' }, box(0, 0, 6, 0.2)), { g: 'golv', t: 'IfcSlab', n: 'Golv', b: [0, 0, 6, 4], f: 1 },
      { g: 'ho', t: 'IfcFurniture', n: 'Ho', b: [1, 0.2, 1.5, 0.7] }, { g: 'ror', t: 'IfcPipeSegment', n: 'Rör', b: [0, 0, 6, 3.9] }], rooms: [{ g: 'rum', n: 'Kök', tris: [0, 0.2, 6, 0.2, 6, 4, 0, 0.2, 6, 4, 0, 4], outline: [] }] };
    const about = (x, y, reach = 0.2) => r.near(storey, x, y, reach).map((x) => x.guid);
    assert.deepEqual(about(3, 0.1), ['vagg', 'ror', 'golv', storey.guid], 'in the wall');
    assert.deepEqual(about(1.2, 0.3), ['ho', 'vagg', 'rum', 'ror', 'golv', storey.guid], 'on the basin beside the wall');
    assert.deepEqual(about(4, 2), ['rum', 'ror', 'golv', storey.guid], 'on the floor of the room');
    assert.equal(r.distanceTo(storey.elements[0].l, 3, 0.5).toFixed(2), '0.30');
    const p = r.placeOf(storey, 1.2, 0.3, r.near(storey, 1.2, 0.3, 0.2)[0]);
    assert.ok(p.guid === 'ho' && p.room === 'Kök' && p.roomGuid === 'rum' && p.storeyGuid === storey.guid, JSON.stringify(p));
    const texts = r.textsOf({ values: { anmarkning: 'Läcker\nSedan i mars' }, place: p });
    assert.equal(texts.title, 'Ho: Läcker');
    assert.ok(texts.description.startsWith('Läcker\nSedan i mars\nPlan 1') && texts.description.includes('ho') && texts.description.includes(t('remark.bcf.room', { name: 'Kök' })), texts.description);
    return 'ok';
  });

  test('plan remarks: from a press on the plan in the phone to a BCF file with the wall and the photo', async (assert) => {
    const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb'); const mobile = D.require('mobile/app'); const bcfXml = D.require('data/bcf-xml');
    const remarkForm = D.require('data/remark-form');
    const sheet = document.createElement('link'); sheet.rel = 'stylesheet'; sheet.href = new URL('../src/mobile/mobile.css', location.href).href;
    await new Promise((resolve) => { sheet.onload = resolve; sheet.onerror = resolve; document.head.appendChild(sheet); });
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:360px; height:740px; overflow:auto; z-index:5; background:var(--dm-bg)'; document.body.appendChild(root);
    const { file, guids } = house(); let model = null; let app = null; let issues = null; let form = null;
    const plan = () => root.querySelector('svg[data-remark-plan]');
    const press = (label) => { const b = Array.from(root.querySelectorAll('dm-button')).find((x) => x.getAttribute('label') === label); if (!b) throw new Error('no button: ' + label); /** @type {HTMLElement} */ (b.querySelector('button')).click(); };
    const review = async (take) => { const d = await waitFor(() => document.querySelector('dialog[open] [data-review-issue]'), 5000, 'the review'); const all = d.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button button'); const said = d.textContent; await take(d); /** @type {HTMLElement} */ (all[all.length - 1]).click(); return said; };
    const at = (x, y) => { const p = new DOMPoint(x, -y).matrixTransform(plan().getScreenCTM()); return { clientX: p.x, clientY: p.y }; };
    const send = (type, pointerId, where) => { const el = plan(); el.setPointerCapture = () => {}; el.releasePointerCapture = () => {}; el.dispatchEvent(new PointerEvent(type, Object.assign({ bubbles: true, cancelable: true, pointerId, pointerType: 'touch', isPrimary: pointerId === 1 }, where))); };
    const tap = (where) => { send('pointerdown', 1, where); send('pointerup', 1, where); plan().dispatchEvent(new MouseEvent('click', Object.assign({ bubbles: true, cancelable: true }, where))); };
    try {
      model = await D.require('io/import').run(file, {}, null, 'Anmärkningshuset');
      const plans = await remarkForm.plansOf(model); const [one, two] = plans.storeys;
      assert.ok(plans.storeys.length === 2 && one.elements.length === 6 && two.elements.length === 1 && !plans.short, JSON.stringify(plans.storeys.map((s) => s.elements.map((e) => e.n))));
      const by = (n) => one.elements.find((e) => e.n === n);
      assert.ok(by('Söder').g === guids['Söder'] && by('Söder').l.length && by('Golv').f && !by('Tvättställ').l && by('Tvättställ').b.join() === '0.25,1.75,0.75,2.25', JSON.stringify([by('Söder'), by('Tvättställ')]));
      assert.ok(one.rooms.length === 1 && one.rooms[0].g === guids['101'] && one.guid.length === 22, JSON.stringify([one.guid, one.rooms.map((r) => [r.g, r.n])]));
      const made = await remarkForm.formOf(model, plans); form = made.form;

      app = await mobile.start(root, { hash: '' });
      const kept = await mobile.keep(made.pack.blob, made.pack.name, 'Datorn'); app.state.bundles = await mobile.listBundles(); await app.field.adopt(kept);
      await app.field.open((await mobile.listBundles()).find((b) => b.kind === 'form' && b.form.id === form.id));
      await waitFor(plan, 3000, 'the plan');
      assert.ok(plan().hasAttribute('data-whole') && root.scrollWidth <= root.clientWidth + 1, 'the whole plan, and nothing off the side');
      for (const b of root.querySelectorAll('[data-remark-zoom] button')) assert.ok(b.getBoundingClientRect().height >= 44 && b.getBoundingClientRect().width >= 44, 'large enough for a finger');

      // Two fingers apart make it larger, one moves it, and neither places a remark.
      const a = at(2, 2); const b = at(4, 2);
      send('pointerdown', 1, a); send('pointerdown', 2, b);
      send('pointermove', 1, { clientX: a.clientX - 40, clientY: a.clientY }); send('pointermove', 2, { clientX: b.clientX + 40, clientY: b.clientY });
      send('pointerup', 1, { clientX: a.clientX - 40, clientY: a.clientY }); send('pointerup', 2, { clientX: b.clientX + 40, clientY: b.clientY });
      const view = () => app.field.remark.views.get('Plan 1');
      assert.ok(view().k > 1.3 && !plan().hasAttribute('data-whole') && !app.field.edit, 'made larger: ' + JSON.stringify(view()));
      const was = view().x; const c = at(3, 2);
      send('pointerdown', 1, c); send('pointermove', 1, { clientX: c.clientX - 30, clientY: c.clientY }); send('pointerup', 1, { clientX: c.clientX - 30, clientY: c.clientY });
      plan().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: c.clientX - 30, clientY: c.clientY }));
      assert.ok(view().x > was && !app.field.edit, `moved and nothing placed: ${was} ${view().x}`);
      for (let i = 0; i < 6; i++) /** @type {HTMLElement} */ (root.querySelector('[data-remark-zoom="out"] button')).click();
      assert.ok(plan().hasAttribute('data-whole'), 'whole again');

      // A press on the south wall begins a remark about it.
      tap(at(3, 0.1));
      await waitFor(() => app.state.screen === 'fieldrow' && app.field.edit && app.field.edit.place, 5000, 'the remark');
      const place = app.field.edit.place;
      assert.ok(place.guid === guids['Söder'] && place.typ === 'IfcWall' && place.storey === 'Plan 1' && Math.abs(place.x - 3) < 0.05 && Math.abs(place.y - 0.1) < 0.05, JSON.stringify(place));
      const about = root.querySelector('[data-remark-about]');
      assert.ok(about && about.getAttribute('data-remark-about') === guids['Söder'] && root.querySelector('[data-remark-chosen]').getAttribute('d'), 'said and drawn');
      // Moved to the basin, then said to be about the room instead.
      tap(at(0.5, 2));
      await waitFor(() => app.field.edit.place.guid === guids['Tvättställ'], 3000, 'the basin');
      assert.equal(app.field.edit.place.roomGuid, guids['101'], 'in the kitchen');
      app.field.remark.choose(guids['101']); assert.equal(app.field.edit.place.typ, 'IfcSpace');
      tap(at(3, 0.1)); await waitFor(() => app.field.edit.place.guid === guids['Söder'], 3000, 'the wall again');

      // Without words it is not kept.
      await app.field.addPhotos([await photoFile()]);
      press(t('common.save'));
      await waitFor(() => Array.from(root.querySelectorAll('.dm-field-error')).some((e) => !e.hidden && e.textContent === t('field.err.required')), 3000, 'the words asked for');
      const note = /** @type {any} */ (root.querySelector('[data-field="anmarkning"]')); note.value = 'Spricka vid sockeln, ring 070-123 45 67'; note.dispatchEvent(new Event('input', { bubbles: true }));
      press(t('common.save'));
      await waitFor(() => app.field.rows.length === 1 && root.querySelector('[data-remark-pin]'), 5000, 'kept, and on the plan');
      assert.ok(app.field.rows[0].place.guid === guids['Söder'] && !app.field.draft, 'kept with its wall');

      // No in the review: nothing leaves.
      const no = app.field.packages(app.field.rows);
      const dlg = await waitFor(() => document.querySelector('dialog[open] [data-review-issue]'), 5000, 'the review'); /** @type {HTMLElement} */ (dlg.closest('dialog').querySelector('.dm-dialog-actions dm-button button')).click();
      assert.equal((await no).length, 0, 'nothing');
      // Yes: a BCF file.
      const packing = app.field.packages(app.field.rows);
      const said = await review(async (d) => { assert.ok(d.querySelector('[data-review-issue-texts]') && d.querySelector('[data-review-issue-photo]'), 'the texts and the photo are asked about'); });
      assert.ok(said.includes('Anmärkningshuset'), said);
      const [pack] = await packing;
      assert.ok(/\.bcfzip$/.test(pack.name) && pack.rows.length === 1, pack.name);
      const read = await bcfXml.read(new Uint8Array(await pack.data.arrayBuffer()));
      assert.ok(read.topics.length === 1 && read.topics[0].title.startsWith('Söder: Spricka vid sockeln') && !JSON.stringify(read.topics).includes('123 45 67'), JSON.stringify(read.topics[0]));
      assert.ok(read.components.length === 2 && read.components.every((x) => x.ifc_guid === guids['Söder'] && x.role === 'selection'), JSON.stringify(read.components));
      const photo = read.snapshots.find((x) => x.type === 'image/jpeg');
      assert.ok(read.snapshots.length === 2 && photo && exif.parse(photo.bytes) === null && read.snapshots.some((x) => x.type === 'image/png'), 'the photo without EXIF, and the plan');
      // The same remark is the same topic when it is sent again.
      const again = app.field.packages(app.field.rows); await review(async () => {});
      assert.equal((await bcfXml.read(new Uint8Array(await (await again)[0].data.arrayBuffer()))).topics[0].guid, read.topics[0].guid);
      // The computer reads it as issues.
      issues = await D.require('io/import').run(new File([pack.data], pack.name, { type: pack.type }), {}, null, 'Anmärkningarna');
      assert.ok(issues.source.format === 'bcf' && issues.rowCount === 1, JSON.stringify(issues.source));

      // The keys move the place on the remark's own page.
      app.field.openRow(app.field.rows[0]); await waitFor(plan, 3000, 'the remark again');
      const x = app.field.edit.place.x; plan().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      await waitFor(() => app.field.edit.place.x > x, 3000, 'moved by a key');
      return 'ok';
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      if (app) {
        for (const r of (form && (await idb.getSetting('mobile.field.rows.' + form.id, []))) || []) for (const p of r.photos || []) await idb.deleteBlob('mfield:' + p.name);
        if (form) { await idb.setSetting('mobile.field.rows.' + form.id, []); await idb.setSetting('mobile.field.draft.' + form.id, null); }
        app.destroy(); for (const b of await mobile.listBundles()) await mobile.removeBundle(b.id);
      }
      if (issues) for (const d of await datasets.list()) if (d.name.startsWith('Anmärkningarna')) await datasets.remove(d.id).catch(() => {});
      if (model) await datasets.remove(model.id).catch(() => {});
      root.remove(); sheet.remove();
    }
  }, 120000);

  test('plan remarks: from the card in Kontrollera to the phone on this device and back, and a changed remark into the same issues', async (assert) => {
    const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb'); const handoff = D.require('platform/storage/handoff');
    await D.ensure(['mobile', 'field', 'cde', 'kontrollera']); const mobile = D.require('mobile/app');
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:360px; height:740px; overflow:auto; z-index:5; background:var(--dm-bg)'; document.body.appendChild(root);
    const before = new Set((await datasets.list('all')).map((d) => d.id)); const { file, guids } = house(); let app = null; let form = null; const boxes = ['mobile', 'app'];
    const p = await D.require('tests/person').start(); const last = '.dm-dialog-actions dm-button:last-child';
    const card = () => D.require('tests/open-check').step(p.root, 'plan-remarks');
    const button = (label) => { const b = Array.from(root.querySelectorAll('dm-button')).find((x) => x.getAttribute('label') === label); if (!b) throw new Error('no button: ' + label); /** @type {HTMLElement} */ (b.querySelector('button')).click(); };
    const write = async (text) => { const note = /** @type {any} */ (await waitFor(() => root.querySelector('[data-field="anmarkning"]'), 5000, 'the words')); note.value = text; note.dispatchEvent(new Event('input', { bubbles: true })); button(t('common.save')); await waitFor(() => app.state.screen === 'field' && app.field.rows.some((r) => r.values.anmarkning === text), 5000, 'kept'); };
    const send = async () => { const sending = app.field.toLocalApp(); await waitFor(() => document.querySelector('dialog[open] [data-review-issue]'), 5000, 'the review'); await p.press(last, 'the review'); await sending; assert.equal(await handoff.count('app'), 1, 'one file for the app'); };
    try {
      for (const b of boxes) await handoff.clear(b);
      const model = await p.takeIn([file]); await p.mode('kontrollera');
      if (p.shell.store.get().selectedId !== model.id) await p.pick(model.id);
      await waitFor(card, 30000, 'the card'); await p.press('[data-card="plan-remarks"] [data-remark-tophone]', 'Till telefonen');
      const said = await waitFor(() => document.querySelector('dialog[open] [data-remark-review]'), 30000, 'what leaves');
      assert.ok(said.textContent.includes('Kök') && !said.querySelector('[data-remark-over]'), said.textContent);
      await p.press(last, 'Fortsätt'); await waitFor(() => p.shell.store.get().mode === 'dela' && p.shell.store.get().devicesPending, 20000, 'Enheter in Dela');
      await p.press('[data-devices-local="send"]', 'to Mobil on this device', 20000); await waitFor(async () => (await handoff.count('mobile')) === 1, 5000, 'the form in the box');

      app = await mobile.start(root, { hash: '' });
      const bundle = await waitFor(() => app.field.forms().find((b) => b.form.id === 'anm-' + model.id), 8000, 'the form on the phone'); form = bundle.form;
      await app.field.open(bundle); await waitFor(() => root.querySelector('svg[data-remark-plan]'), 5000, 'the plan');
      await app.field.remark.press(3, 0.1, 0.2); await waitFor(() => app.field.edit && app.field.edit.place, 5000, 'the place'); assert.equal(app.field.edit.place.guid, guids['Söder']);
      await write('Spricka'); await send();
      await p.press('[data-devices-local="take"]', 'from Mobil here', 20000);
      const issues = await waitFor(async () => (await datasets.list()).find((d) => !before.has(d.id) && d.source && d.source.format === 'bcf' && d.columns.some((c) => c.name === 'topic_status')), 10000, 'the issues');
      await waitFor(async () => (await handoff.count('app')) === 0, 5000, 'taken'); const count = async () => (await datasets.list()).filter((d) => !before.has(d.id)).length; const had = await count();
      const rows = async () => (await (await datasets.ensureOpen(issues.id)).engine.exec('select title, topic_status from data'))[0].values;
      // The issue is closed here; then the phone changes the words and sends it again.
      const h = await datasets.ensureOpen(issues.id); await h.engine.run("update data set topic_status = 'Closed'"); await datasets.save(issues.id);
      await app.field.openRow(app.field.rows[0]); await write('Sprickan är längre'); await send();
      await p.press('[data-devices-local="take"]', 'from Mobil here again', 20000);
      const box = await waitFor(() => document.querySelector('dialog[open] [data-bcf-merge]'), 10000, 'the question'); assert.ok(box.querySelector('[data-bcf-merge-count="changed:1"]') && box.querySelector('[data-bcf-merge-count="new:0"]') && box.textContent.includes(issues.name), box.textContent);
      await p.press(last, 'Ta in'); await waitFor(async () => (await handoff.count('app')) === 0, 8000, 'taken again');
      assert.ok(await count() === had && JSON.stringify(await rows()) === JSON.stringify([['Söder: Sprickan är längre', 'Closed']]), JSON.stringify([await count(), had, await rows()]));
      return 'ok';
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      if (form) { await idb.setSetting('mobile.field.rows.' + form.id, []); await idb.setSetting('mobile.field.draft.' + form.id, null); }
      if (app) { app.destroy(); for (const b of await mobile.listBundles()) await mobile.removeBundle(b.id); }
      for (const b of boxes) await handoff.clear(b);
      await p.leave(); root.remove();
      for (const d of await datasets.list('all')) if (!before.has(d.id)) await datasets.remove(d.id).catch(() => {});
    }
  }, 180000);
})();
