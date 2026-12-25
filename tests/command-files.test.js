// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for files in and out through the commands (data/command-files, P-2765, F822 a): import_file reads a text, a file and an address as
 * Inhämta does and takes in nothing but data, export_dataset writes every format the dataset has and says which those are, and
 * fetch_file hands a file out only after the person's yes and the review of personal data. Nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const overlays = D.require('ui/overlays');
  const t = D.require('ui/i18n').t;
  commands.setStrict(true);
  const created = [];
  const yes = { approve: async () => true };
  const base64 = (/** @type {string} */ s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  async function table(name, person) {
    const meta = await datasets.create({ name, columns: [{ name: 'plats', type: 'text' }, { name: person ? 'epost' : 'antal', type: person ? 'text' : 'integer' }], rows: person ? [['Ale', 'nils.prov@example.org'], ['Borås', 'vera.prov@example.org'], ['Orust', 'sten.prov@example.org']] : [['Ale', 10], ['Borås', 3]] });
    created.push(meta.id); return meta;
  }
  /** Runs `fn` with the app's dialog answered by `answer`, and gives the dialogs shown. */
  async function answering(answer, fn) {
    const own = overlays.dialog.open; /** @type {any[]} */ const shown = [];
    overlays.dialog.open = async (/** @type {any} */ spec) => { shown.push(spec); return answer; };
    try { await fn(); } finally { overlays.dialog.open = own; }
    return shown;
  }
  const kept = (out) => { assertOk(out); return out.result.files[0]; };
  function assertOk(out) { if (!out.ok) throw new Error(out.error); }
  const imported = (out) => { assertOk(out); for (const d of out.result.datasets) created.push(d.id); return out.result.datasets; };

  test('command files: a text, a file as base64 and an address become datasets once the person has said yes', async (assert) => {
    const before = (await datasets.list()).length;
    const no = await commands.run('import_file', { name: 'a.csv', text: 'plats;antal\nAle;1' }, { approve: async () => false });
    assert.ok(no.refused && (await datasets.list()).length === before, 'nothing without a yes');
    const [csv] = imported(await commands.run('import_file', { name: 'Kommuner_prov.csv', text: 'plats;antal\nAle;10\nBorås;3' }, yes));
    assert.deepEqual([csv.name, csv.kind, csv.rows], ['Kommuner prov', 'table', 2]);
    const [pasted] = imported(await commands.run('import_file', { text: '[{"a": 1}, {"a": 2}, {"a": 3}]' }, yes));
    assert.equal(pasted.rows, 3, 'JSON without a name is recognised by what it is');
    const [file] = imported(await commands.run('import_file', { name: 'C:\\mapp\\punkter.geojson', content_base64: base64('{"type":"FeatureCollection","features":[{"type":"Feature","properties":{"namn":"Å"},"geometry":{"type":"Point","coordinates":[14,61]}}]}') }, yes));
    assert.deepEqual([file.name, file.rows], ['punkter', 1], 'the folder is no part of the name');
    const urlImport = D.require('io/url-import'); const own = urlImport.fetchFile; let asked = /** @type {any} */ (null);
    urlImport.fetchFile = async (/** @type {string} */ url, /** @type {any} */ o) => { asked = [url, o]; return new File(['x,y\n1,2'], 'data.csv'); };
    try {
      const [far] = imported(await commands.run('import_file', { address: 'https://data.example.org/data.csv', name: 'Fjärran.csv' }, yes));
      assert.deepEqual(asked, ['https://data.example.org/data.csv', { perHost: true }], 'its own host is asked about');
      assert.equal((await datasets.get(far.id)).source.url, 'https://data.example.org/data.csv');
      assert.equal(far.name, 'Fjärran');
      asked = null;
      for (const address of ['file:///C:/hemligt.txt', 'dataspatium-asset://webr/x', 'javascript:alert(1)']) assert.ok(!(await commands.run('import_file', { address }, yes)).ok && !asked, address);
    } finally { urlImport.fetchFile = own; }
    return 'ok';
  });

  test('command files: what is not data, not one source or not readable is refused, and leaves nothing behind', async (assert) => {
    const before = (await datasets.list()).length; const flows = (await commands.run('list_items', { type: 'flows' })).result.items.length;
    const zip = D.require('platform/storage/zip'); const bundle = await zip.createZip({ 'manifest.json': JSON.stringify({ app: 'Dataspatium', datasets: [] }) }, {});
    const packed = base64(''); assert.equal(packed, '');
    const bytes = new Uint8Array(bundle instanceof Blob ? await bundle.arrayBuffer() : bundle); let raw = ''; for (const b of bytes) raw += String.fromCharCode(b);
    const cases = [
      [{}, t('commands.err.import.one')], [{ text: 'a', address: 'https://example.org/a.csv' }, t('commands.err.import.one')],
      [{ name: 'x.csv', content_base64: '%%%' }, t('commands.err.base64')], [{ name: 'x.csv', text: '' }, t('commands.err.import.empty')],
      [{ name: 'flode.json', text: JSON.stringify({ format: 'dataspatium-flow/1', name: 'Smyg', atStart: true, steps: [] }) }, t('commands.err.import.own')],
      [{ name: 'bok.ipynb', text: '{"nbformat": 4, "cells": []}' }, t('commands.err.import.own')],
      [{ name: 'paket.zip', content_base64: btoa(raw) }, t('commands.err.import.own')],
      [{ name: 'okand.xyzzy', content_base64: base64('\u0001\u0002') }, t('commands.err.import.unknown', { name: 'okand.xyzzy' })],
    ];
    for (const [args, said] of cases) { const out = await commands.run('import_file', args, yes); assert.ok(!out.ok && out.error === said, JSON.stringify([args, out]).slice(0, 300)); }
    assert.equal((await datasets.list()).length, before); assert.equal((await commands.run('list_items', { type: 'flows' })).result.items.length, flows);
    const quiet = await commands.run('import_file', { name: 'a.csv', text: 'a;b\n1;2' }, Object.assign({ unattended: true }, yes));
    assert.ok(!quiet.ok && quiet.error === t('commands.err.attended', { name: 'import_file' }), 'never where nobody is there');
    return cases.length + ' refused';
  });

  test('command files: export_dataset writes the formats the dataset has, and says which when it lacks one', async (assert) => {
    const ds = await table('Filprov format');
    for (const format of ['pdf', 'dcat', 'datapackage']) { const out = await commands.run('export_dataset', { dataset: ds.id, format }, yes); assert.ok(out.ok && out.result.files.length === 1, format + ': ' + out.error); commands.take(out.result.files[0]); }
    const wrong = await commands.run('export_dataset', { dataset: ds.id, format: 'model-original' }, yes);
    assert.ok(!wrong.ok && wrong.error.includes('csv') && !wrong.error.split(': ')[1].includes('model-'), String(wrong.error));
    const engine = await commands.run('export_dataset', { dataset: ds.id, format: 'parquet' }, Object.assign({ unattended: true }, yes));
    assert.ok(!engine.ok && engine.error === t('flows.block.format', { name: t('export.format.parquet') }), 'an engine is not started where nobody is there: ' + engine.error);
    const flows = D.require('data/flows');
    assert.deepEqual([(await flows.STEPS.export.blockers({ format: 'csv' })).length, (await flows.STEPS.export.blockers({ format: 'model-obj' })).length], [0, 1]);
    return 'ok';
  });

  test('command files: fetch_file hands out what is approved and reviewed, and nothing else', async (assert) => {
    const plain = await table('Filprov utan'); const person = await table('Filprov med', true);
    const name = kept(await commands.run('export_dataset', { dataset: plain.id, format: 'csv' }, yes));
    assert.ok((await commands.run('fetch_file', { file: name }, { approve: async () => false })).refused, 'not without a yes');
    assert.ok(!(await commands.run('fetch_file', { file: 'finns inte.csv' }, yes)).ok);
    let shown = await answering(false, async () => {
      const got = await commands.run('fetch_file', { file: name }, yes); assertOk(got);
      assert.ok(got.result.encoding === 'utf-8' && /Ale[;,]10/.test(got.result.content) && got.result.content.charCodeAt(0) === 0xfeff === /^\ufeff/.test(got.result.content), got.result.content);
      assert.equal(new TextEncoder().encode(got.result.content).length, got.result.size, 'byte for byte');
    });
    assert.equal(shown.length, 0, 'nothing personal, nothing asked beyond the yes');
    const book = kept(await commands.run('export_dataset', { dataset: plain.id, format: 'xlsx' }, yes));
    const xlsx = await commands.run('fetch_file', { file: book }, yes); assertOk(xlsx);
    assert.ok(xlsx.result.encoding === 'base64' && atob(xlsx.result.content).startsWith('PK') && atob(xlsx.result.content).length === xlsx.result.size);

    const people = kept(await commands.run('export_dataset', { dataset: person.id, format: 'csv' }, yes));
    shown = await answering(false, async () => { const got = await commands.run('fetch_file', { file: people }, yes); assert.ok(!got.ok && got.refused && got.error === t('commands.err.review'), JSON.stringify(got)); });
    assert.equal(shown.length, 1, 'the review came up'); assert.equal(shown[0].title, t('review.title'));
    await answering(true, async () => {
      const got = await commands.run('fetch_file', { file: people }, yes); assertOk(got);
      assert.ok(got.result.changed_in_review === true && !got.result.content.includes('example.org') && got.result.content.includes('Orust'), got.result.content);
    });
    assert.ok((await commands.run('read_rows', { dataset: person.id })).result.rows[0][1].includes('example.org'), 'the dataset is as it was');
    // In a flow the step is the person's own, and the review comes up all the same.
    shown = await answering(false, async () => { assert.ok(!(await commands.run('fetch_file', { file: people }, { trusted: true, saved: true })).ok); });
    assert.equal(shown.length, 1);
    assert.ok(!(await commands.run('fetch_file', { file: people }, { trusted: true, unattended: true })).ok, 'never where nobody is there');
    // The dataset changed after the file was made: what is reviewed would not be what is in the file.
    assertOk(await commands.run('table.rename_column', { dataset: person.id, column: 'epost', name: 'annat' }, yes));
    let old; shown = await answering(true, async () => { old = await commands.run('fetch_file', { file: people }, yes); }); assert.equal(shown.length, 0, 'before the change has been saved, too');
    assert.ok(!old.ok && old.error === t('commands.err.file.old', { name: people }), JSON.stringify(old));
    commands.take(name); commands.take(book); commands.take(people);
    return 'ok';
  });

  test('command files: a file whose contents nobody can read through is named before it goes', async (assert) => {
    const plain = await table('Filprov plan');
    const run = await commands.run('run_plan', { name: 'Filprov', steps: JSON.stringify([{ type: 'command', params: { command: 'export_dataset', args: { dataset: plain.id, format: 'csv' } } }]) }, yes); assertOk(run);
    const name = run.result.files[0]; assert.ok(name, JSON.stringify(run.result));
    let shown = await answering(false, async () => { assert.ok((await commands.run('fetch_file', { file: name }, yes)).refused); });
    assert.ok(shown.length === 1 && shown[0].body.querySelector('[data-review-unread="1"]') && shown[0].body.textContent.includes(name));
    shown = await answering(true, async () => { assertOk(await commands.run('fetch_file', { file: name }, yes)); });
    assert.equal(shown.length, 1); commands.take(name);
    return 'ok';
  });

  test('command files: cleanup', async () => { for (const id of created) { try { await datasets.remove(id); } catch (_e) { /* gone */ } } });
})();
