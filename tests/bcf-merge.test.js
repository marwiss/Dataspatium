// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A BCF file whose topics are here already (data/bcf-merge, P-2548): a changed topic is changed in the dataset that has it, a new one
 * is added, what was changed here since stays with its comments, both sides' words are kept where both changed, a file taken in twice
 * changes nothing, and the question says what is new, changed and unchanged. Made-up issues only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const G = (n) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
  const WALL = '0BcfVagg00000000000000'; const DOOR = '0BcfDorr00000000000000';
  async function waitFor(fn, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > 8000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); } }
  async function png(colour) {
    const c = document.createElement('canvas'); c.width = c.height = 16; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); g.fillStyle = colour; g.fillRect(0, 0, 16, 16);
    return { bytes: new Uint8Array(await (await new Promise((resolve) => c.toBlob(resolve, 'image/png'))).arrayBuffer()), type: 'image/png' };
  }
  const item = async (n, title, o = {}) => ({ topic: Object.assign({ guid: G(n), title, description: 'Beskrivning ' + n, topic_type: 'Issue', topic_status: 'Open', creation_date: '2026-05-03T10:00:00Z' }, o.topic), comments: o.comments || [], header: [],
    viewpoints: o.colour ? [{ viewpoint: { guid: G(50 + n), components: { selection: [{ ifc_guid: o.about || WALL }], coloring: [], visibility: { default_visibility: true } }, perspective_camera: D.require('data/bcf-xml').cameraOfBox({ min: [0, 0, 0], max: [1, 1, 2] }) }, snapshot: await png(o.colour) }] : [] });
  const fileOf = async (items, name) => new File([await D.require('data/bcf-xml').write(items, { projectName: 'Provhuset' })], name, { type: 'application/zip' });
  const rowsOf = async (id, columns) => { const r = await (await D.require('data/datasets').ensureOpen(id)).engine.exec(`select ${columns} from data order by rowid`); return r[0] ? r[0].values : []; };
  async function withClean(fn) {
    const datasets = D.require('data/datasets'); const before = new Set((await datasets.list('all')).map((d) => d.id));
    try { return await fn(datasets, D.require('io/import'), async () => (await datasets.list()).filter((d) => !before.has(d.id))); } finally { for (const d of await datasets.list('all')) if (!before.has(d.id)) await datasets.remove(d.id).catch(() => {}); }
  }

  test('bcf merge: a changed and a new topic go into the dataset that has the file, and what was changed here stays', (assert) => withClean(async (datasets, importer, made) => {
    await D.ensure(['cde']); const merge = D.require('data/bcf-merge'); const bcfXml = D.require('data/bcf-xml'); const files = D.require('data/dataset-files');
    const first = await importer.run(await fileOf([await item(1, 'Spricka', { colour: 'tan' }), await item(2, 'Glipa', { colour: 'red' }), await item(3, 'Fukt')], 'rond.bcfzip'), {}, null, 'Ronden');
    assert.equal((await made()).length, 2, 'the topics and what they point at');
    // Work here: a status and a person, a title of one, a row taken away, and a comment on a row.
    const h = await datasets.ensureOpen(first.id);
    await h.engine.run("update data set topic_status = 'Closed', assigned_to = 'Snickaren' where guid = ?", [G(1)]); await h.engine.run("update data set title = 'Glipa vid karmen' where guid = ?", [G(2)]); await h.engine.run('delete from data where guid = ?', [G(3)]); await datasets.refreshCounts(h); await datasets.save(first.id);

    const next = await fileOf([await item(1, 'Spricka, längre', { colour: 'blue', about: DOOR, topic: { modified_date: '2026-05-04T10:00:00Z' } }), await item(2, 'Glipa i golvet', { colour: 'red' }), await item(3, 'Fukt'), await item(4, 'Ny', { colour: 'green', comments: [{ guid: G(90), comment: 'Med ljud', date: '2026-05-04T10:00:00Z', author: 'Prov' }] })], 'rond 2.bcfzip');
    const read = await bcfXml.read(new Uint8Array(await next.arrayBuffer()));
    const [found] = await merge.find(read); assert.ok(found.meta.id === first.id && found.shared === 2, JSON.stringify(found));
    const p = await merge.plan(found.meta, read); const of = (n) => p.topics.find((x) => x.guid === G(n));
    assert.deepEqual(p.topics.map((x) => x.state), ['changed', 'changed', 'same', 'new'], JSON.stringify(p.topics));
    assert.ok(of(1).fields.join() === 'title' && of(1).pictures === 1 && !of(1).clashes.length && of(2).clashes.join() === 'title' && !of(2).fields.length && !of(2).pictures, JSON.stringify([of(1), of(2)]));

    const into = await importer.run(next, { arrival: async (list, r) => merge.apply(await merge.plan(list[0].meta, r)) }, null, 'Ronden igen');
    assert.equal(into.id, first.id, 'the same dataset');
    assert.deepEqual(await rowsOf(first.id, 'guid, title, topic_status, assigned_to'), [[G(1), 'Spricka, längre', 'Closed', 'Snickaren'], [G(2), 'Glipa vid karmen', 'Open', null], [G(4), 'Ny', 'Open', null]]);
    const all = await made(); assert.equal(all.length, 3, 'the comments came with it: ' + all.map((d) => d.name).join());
    const notes = all.find((d) => d.name === 'Ronden: ' + t('opencde.kind.comments')); const parts = all.find((d) => d.name === 'Ronden: ' + t('opencde.kind.components'));
    const said = await rowsOf(notes.id, 'topic_guid, comment'); assert.ok(said.length === 2 && said.some((x) => x[0] === G(2) && x[1].includes('Glipa i golvet')) && said.some((x) => x[0] === G(4) && x[1] === 'Med ljud'), JSON.stringify(said));
    assert.deepEqual((await rowsOf(parts.id, 'topic_guid, ifc_guid')).map((x) => x.join()).sort(), [[G(1), DOOR].join(), [G(2), WALL].join(), [G(4), WALL].join()], 'the changed one points at the door now');
    assert.ok((await datasets.listVersions(first.id)).length === 1 && (await datasets.log(first.id)).some((x) => x.action === 'bcf'), 'a version from before, and logged');
    const kept = await files.list(first.id, 'original'); assert.equal(kept.length, 1, 'one file');
    const whole = await bcfXml.read((await files.read(first.id, kept[0].name)).bytes); assert.ok(whole.topics.length === 4 && whole.snapshots.length === 3 && whole.comments.length === 1, JSON.stringify([whole.topics.length, whole.snapshots.length]));

    // A comment written here in the comments, then the same file again: nothing changes, and nothing is lost.
    await datasets.appendRows(notes.id, { columns: ['topic_guid', 'guid', 'comment'], rows: [[G(1), G(91), 'Lagad i dag']] }, { mode: 'append' });
    const again = await merge.plan(await datasets.get(first.id), read); assert.ok(again.same.length === 4 && !again.clashes.length, JSON.stringify(again.topics.map((x) => [x.state, x.fields, x.clashes, x.pictures, x.comments])));
    await merge.apply(again); assert.ok((await datasets.listVersions(first.id)).length === 1 && (await rowsOf(notes.id, 'comment')).length === 3, 'as it was');
    // One that is sent alone leaves the others alone.
    const one = await fileOf([await item(4, 'Ny, större', { colour: 'green' })], 'rond 3.bcfzip'); const r3 = await bcfXml.read(new Uint8Array(await one.arrayBuffer()));
    await merge.apply(await merge.plan(await datasets.get(first.id), r3));
    assert.ok((await rowsOf(first.id, 'title')).map((x) => x[0]).join() === 'Spricka, längre,Glipa vid karmen,Ny, större' && (await rowsOf(notes.id, 'comment')).length === 3, 'only the one, and every comment');
    return 'ok';
  }), 60000);

  test('bcf merge: the question says what is new, changed and unchanged, and is asked only when a person can answer', (assert) => withClean(async (datasets, importer, made) => {
    await D.ensure(['cde']); const arrival = D.require('ui/share/bcf-arrival');
    const first = await importer.run(await fileOf([await item(11, 'Ett'), await item(12, 'Två')], 'a.bcfzip'), {}, null, 'Frågan');
    const items = [await item(11, 'Ett'), await item(12, 'Tvåan'), await item(13, 'Tre')]; const next = () => fileOf(items, 'b.bcfzip');
    const run = async (press) => {
      const going = importer.run(await next(), { arrival: arrival.ask }, null, 'Frågan igen').then((meta) => ({ meta, error: '' }), (err) => ({ meta: null, error: err.message }));
      const box = await waitFor(() => document.querySelector('dialog[open] [data-bcf-merge]'), 'the question'); const dialog = /** @type {HTMLElement} */ (box.closest('dialog'));
      const counts = Array.from(box.querySelectorAll('[data-bcf-merge-count]')).map((x) => x.getAttribute('data-bcf-merge-count')); const words = box.textContent;
      /** @type {HTMLElement} */ (dialog.querySelectorAll('.dm-dialog-actions dm-button button')[press]).click();
      return Object.assign(await going, { counts, words });
    };
    const no = await run(0); assert.ok(no.error === t('bcf.merge.cancelled') && (await made()).length === 1, 'cancelled: nothing');
    assert.deepEqual(no.counts, ['new:1', 'changed:1', 'same:1']); assert.ok(no.words.includes('Frågan') && no.words.includes('Tre') && no.words.includes(t('bcf.merge.field.title').toLowerCase()), no.words);
    const own = await run(1); assert.ok(own.meta && own.meta.id !== first.id && (await made()).length === 2, 'a dataset of its own');
    await datasets.remove(own.meta.id);
    const into = await run(2); assert.ok(into.meta && into.meta.id === first.id && into.meta.rowCount === 3 && (await made()).length === 1, JSON.stringify(into.meta && into.meta.rowCount));
    // Without a person, as in a flow, a file is a dataset as before.
    if (!(D.shell && D.shell.root && D.shell.root.isConnected)) assert.ok((await importer.run(await next(), {}, null, 'Utan fråga')).id !== first.id, 'not asked');
    return 'ok';
  }), 60000);
})();
