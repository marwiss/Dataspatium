// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a dataset of issues written as a BCF file (P-2881): what was changed in the app is in it with the comments, the camera and the
 * picture, the review asks first and masks unless the person keeps, a file attached is left out and told of, and cancelled there is no
 * file. The issues are made up. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t;
  commands.setStrict(true); const yes = { approve: async () => true };

  test('bcf file: a dataset of issues goes out as BCF with what was changed here, reviewed, and none when it is cancelled', async (assert) => {
    const before = new Set((await datasets.list('all')).map((d) => d.id)); const overlays = D.require('ui/overlays'); const open = overlays.dialog.open; await D.ensure(['cde']); const bcfXml = D.require('data/bcf-xml');
    let asked = 0; let answer = async (/** @type {any} */ _body) => true; overlays.dialog.open = async (/** @type {any} */ o) => { if (!o.body.matches('[data-review-issue]')) throw new Error('another dialog'); asked++; return answer(o.body); };
    try {
      const c = document.createElement('canvas'); c.width = c.height = 16; const g = /** @type {any} */ (c.getContext('2d')); g.fillStyle = 'tan'; g.fillRect(0, 0, 16, 16); const png = new Uint8Array(await (/** @type {any} */ (await new Promise((resolve) => c.toBlob(resolve, 'image/png')))).arrayBuffer());
      const G = (n) => `00000000-0000-4000-8000-0000000000${n}`; const WALL = '0BcfVagg00000000000000';
      const blob = await bcfXml.write([{ topic: { guid: G(71), title: 'Spricka', description: 'Ring 070-123 45 67', topic_type: 'Issue', topic_status: 'Open', creation_date: '2026-05-03T10:00:00Z', creation_author: 'anna@example.test' }, comments: [{ guid: G(72), date: '2026-05-03T11:00:00Z', author: 'anna@example.test', comment: 'Skriv till bo@example.test' }],
        viewpoints: [{ viewpoint: { guid: G(73), perspective_camera: bcfXml.cameraOfBox({ min: [0, 0, 0], max: [1, 1, 1] }), components: { selection: [{ ifc_guid: WALL }], coloring: [], visibility: { default_visibility: true } } }, snapshot: { bytes: png, type: 'image/png' } }],
        documents: [{ filename: 'protokoll.txt', bytes: new TextEncoder().encode('Mötet') }] }, { topic: { guid: G(74), title: 'Glipa', topic_type: 'Issue', topic_status: 'Open', creation_date: '2026-05-03T10:00:00Z' } }], { projectName: 'Provhuset', extensions: { users: ['cilla@example.test'] } });
      const d = await D.require('io/import').run(new File([blob], 'rond.bcfzip'), { arrival: async () => null }, null, 'Ronden ut');
      const NONE = { title: null, description: null, type: null, status: null, priority: null, assigned_to: null, due_date: null, labels: null, comment: null, model: null, elements: null, author: null };
      const changed = await commands.run('change_issue', Object.assign({}, NONE, { dataset: d.id, issue: 'Glipa', status: 'Closed', comment: 'Tätad' }), yes); assert.ok(changed.ok, changed.error);
      const exporter = D.require('io/export'); const ids = async (id) => exporter.formatsFor(await datasets.get(id)).map((f) => f.id); const beside = (await datasets.list()).filter((x) => !before.has(x.id) && x.id !== d.id);
      assert.ok((await ids(d.id)).includes('bcf') && beside.length === 2 && !(await Promise.all(beside.map((x) => ids(x.id)))).flat().includes('bcf'), 'only the issues themselves'); assert.ok(!exporter.sendFormats(await datasets.get(d.id)).some((f) => f.id === 'bcf'), 'never a quiet copy to a server');

      const get = async () => { const out = await commands.run('export_dataset', { dataset: d.id, format: 'bcf' }, yes); assert.ok(out.ok, out.error); const before = asked; const fetched = await commands.run('fetch_file', { file: out.result.files[0] }, yes); assert.ok(fetched.ok && asked === before, 'reviewed once: ' + fetched.error); const file = commands.take(out.result.files[0]); return { out, read: await bcfXml.read(new Uint8Array(await file.blob.arrayBuffer())) }; };
      const one = await get(); const of = (r, n) => r.topics.find((x) => x.guid === G(n)); assert.equal(asked, 1);
      assert.ok(one.read.topics.length === 2 && of(one.read, 74).topic_status === 'Closed' && one.read.comments.some((x) => x.topic_guid === G(74) && x.comment === 'Tätad'), JSON.stringify(one.read.topics.map((x) => [x.title, x.topic_status])));
      const all = JSON.stringify([one.read.topics, one.read.comments, one.read.extensions]); assert.ok(!/070-123|@example/.test(all), all.slice(0, 600)); assert.ok(one.read.viewpoints[0].perspective_camera && one.read.components.some((x) => x.ifc_guid === WALL), 'the camera and what it points at');
      assert.ok(one.read.documents.length === 0 && one.out.result.problems[0] === t('export.bcf.documents', { n: 1 }), JSON.stringify(one.out.result));

      answer = async (body) => { for (const sel of body.querySelectorAll('dm-select')) if (sel.options.some((x) => x.value === 'keep')) { sel.value = 'keep'; sel.dispatchEvent(new Event('change')); } return true; };
      const kept = await get(); assert.ok(of(kept.read, 71).description === 'Ring 070-123 45 67' && kept.read.comments.some((x) => x.comment === 'Skriv till bo@example.test') && !/cilla/.test(JSON.stringify(kept.read.extensions)), 'as it was when the person keeps it');
      answer = async () => false; const no = await commands.run('export_dataset', { dataset: d.id, format: 'bcf' }, yes); assert.ok(!no.ok && no.error === t('export.bcf.cancelled') && asked === 3, JSON.stringify(no));
      const quiet = await commands.run('export_dataset', { dataset: d.id, format: 'bcf' }, Object.assign({ unattended: true }, yes)); assert.ok(!quiet.ok && asked === 3, 'never without a person to ask');
      return `${one.read.snapshots.length} · ${kept.read.snapshots.length}`;
    } finally { overlays.dialog.open = open; for (const x of await datasets.list('all')) if (!before.has(x.id)) await datasets.remove(x.id).catch(() => {}); }
  }, 120000);
})();
