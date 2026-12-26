// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the approval of a writing command (P-2795; ui/approve, ui/whole): nothing that is approved is cut or hidden. The number of
 * steps stands first, the last of very many steps can be read, Approve does not hold before everything has been laid out, code and SQL
 * go to their last line, and what a plan, a flow or a saved script does is shown. Made-up data, nothing on the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) { const until = Date.now() + ms; for (;;) { const x = fn(); if (x) return x; if (Date.now() > until) throw new Error('waited for ' + what); await new Promise((r) => setTimeout(r, 30)); } }
  D.require('data/commands'); const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb'); const flows = D.require('data/flows');
  const t = D.require('ui/i18n').t; const geo = D.require('data/geo');
  const undo = /** @type {Array<() => Promise<any>>} */ ([]);
  /** The dialog of a command, with its answer. */
  async function ask(/** @type {string} */ name, /** @type {any} */ args, options = {}) {
    const answer = D.require('ui/approve').approve({ name }, args, options);
    const box = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector(`dialog[open] [data-assistant-approve="${name}"]`), 8000, 'the approval of ' + name));
    const dlg = /** @type {HTMLElement} */ (box.closest('dialog')); const buttons = () => /** @type {HTMLElement[]} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button button')));
    return { box, dlg, scroll: /** @type {HTMLElement} */ (dlg.querySelector('.dm-dialog-body')), answer, no: async () => { buttons()[0].click(); return answer; }, yes: () => buttons()[1].click(), rows: () => Array.from(box.querySelectorAll('[data-approve-step]')) };
  }
  /** Whether an element is in view in the dialog. */
  const inView = (/** @type {Element} */ el, /** @type {Element} */ within) => { const a = el.getBoundingClientRect(); const b = within.getBoundingClientRect(); return a.height > 0 && a.bottom <= b.bottom + 1 && a.bottom > b.top; };
  const layer = async () => {
    const poly = (/** @type {number} */ e) => JSON.stringify(geo.toWgs84(geo.wktToGeoJson(`POLYGON ((${e} 6571000, ${e + 50} 6571000, ${e + 50} 6571050, ${e} 6571050, ${e} 6571000))`), 'EPSG:3006'));
    const d = await datasets.create({ name: 'Platser att godkänna', columns: [{ name: 'namn', type: 'text' }, { name: 'geometri', type: 'text' }], rows: [['Parken', poly(512000)], ['Torget', poly(512500)]] });
    undo.push(() => datasets.remove(d.id, { permanent: true })); return d;
  };

  test('approve: the last of very many steps is shown, and nothing is approved before it is', async (assert) => {
    const many = Array.from({ length: 1500 }, (_x, i) => ({ tool: 'set_attribute', ids: [i + 1], attribute: 'Name', value: `Vägg ${i + 1} ` + 'x'.repeat(200) })); many[1499].value = 'DET SISTA';
    const d = await ask('change_model', { dataset: null, steps: JSON.stringify(many) }, { source: 'bridge' });
    const count = /** @type {HTMLElement} */ (d.box.querySelector('[data-approve-count]')); assert.equal(count.textContent, t('approve.steps', { n: 1500 })); assert.ok(inView(count, d.scroll), 'the number stands first, in view'); assert.ok(d.box.querySelector('[data-approve-error]').textContent, 'why it cannot be done is told');
    const first = d.rows().length; const left = /** @type {HTMLElement} */ (d.box.querySelector('[data-approve-left]')); assert.ok(first > 20 && first < 1500 && left.textContent === t('approve.left'), `${first} laid out, and it is said: ${left.textContent}`); assert.ok(inView(left, d.scroll), 'said in view, beside Approve');
    // Approve before all of it is there lays out the rest and approves nothing.
    let done = null; d.answer.then((/** @type {boolean} */ x) => { done = x; }); d.yes(); await waitFor(() => left.textContent === t('approve.unread'), 10000, 'told that there was more');
    assert.deepEqual([d.rows().length, done, d.dlg.hasAttribute('open')], [1500, null, true], 'still open'); d.yes(); assert.equal(await d.answer, true, 'the press after that approves');
    // Scrolled to its end, the last step stands there whole.
    const s = await ask('change_model', { dataset: null, steps: JSON.stringify(many) }); let turns = 0;
    await waitFor(() => { s.scroll.scrollTop = s.scroll.scrollHeight; turns++; return s.rows().length === 1500; }, 20000, 'all of it by scrolling');
    const last = s.rows()[1499]; last.scrollIntoView({ block: 'end' }); await new Promise((r) => setTimeout(r, 50));
    assert.ok(inView(last, s.scroll) && last.textContent.startsWith('1500. ') && last.textContent.includes('DET SISTA'), last.textContent); assert.ok(s.rows()[700].textContent.includes('Vägg 701 ' + 'x'.repeat(200)), 'a long value is not cut');
    assert.equal(/** @type {HTMLElement} */ (s.box.querySelector('[data-approve-left]')).textContent, ''); assert.equal(await s.no(), false);
    return `${first} at once, all after ${turns} turns`;
  }, 90000);

  test('approve: code and SQL are shown to the last line, with what cannot be seen written out', async (assert) => {
    const code = Array.from({ length: 6000 }, (_x, i) => `print(${i + 1})  # en rad som är lång nog`).join('\n') + '\nimport os\u202e # sist';
    const d = await ask('run_python', { code }); const pre = /** @type {HTMLElement} */ (d.box.querySelector('[data-approve-code]'));
    assert.ok(d.box.textContent.includes(t('approve.code', { n: 6001 })), 'how many lines'); const wide = await ask('run_r', { code: 'x <- 1' + ' '.repeat(2000) + '; unlink("allt")' }); const pre2 = wide.box.querySelector('[data-approve-code]'); assert.ok(pre2.scrollWidth <= pre2.clientWidth + 1, 'nothing stands outside to the right: ' + pre2.scrollWidth + ' ' + pre2.clientWidth); await wide.no(); assert.ok(!pre.textContent.includes('# sist') && d.box.querySelector('[data-approve-left]').textContent === t('approve.left'), 'said while it is not all there');
    await waitFor(() => { d.scroll.scrollTop = d.scroll.scrollHeight; return pre.textContent.includes('# sist'); }, 20000, 'the last line'); assert.equal(pre.textContent, code.replace('\u202e', '\\u202e')); await d.no();
    const sql = await ask('sql_dataset', { dataset: 'x', name: 'Ny', sql: 'select 1;\n-- slut' }); assert.equal(sql.box.querySelector('[data-approve-code]').textContent, 'select 1;\n-- slut'); assert.ok(sql.box.textContent.includes('Ny')); await sql.no();
    // Every argument whole, an emptied one too, and one that is not what it should be.
    const long = 'y'.repeat(5000) + 'SLUT'; const o = await ask('apply_operation', { dataset: 'x', operation: 'replace_text', params: { find: long, replace: '' } }); const rows = Array.from(o.box.querySelectorAll('li')).map((x) => x.textContent);
    assert.ok(rows.some((x) => x.endsWith(long)) && rows.some((x) => x.endsWith(': ""')), rows.map((x) => x.slice(-20)).join(' | ')); await o.no();
    const odd = await ask('run_python', { code: ['a', 'b'], steps: 'no list' }); assert.ok(/code: \["a","b"\]/.test(odd.box.textContent) && /steps: no list/.test(odd.box.textContent), odd.box.textContent); await odd.no();
    return 'ok';
  }, 60000);

  test('approve: the steps of plans, flows and scripts are shown as what they do', async (assert) => {
    const d = await layer(); const c = await ask('change_layer', { dataset: d.id, steps: [{ tool: 'set_values', id: '1', values: [{ field: 'namn', value: 'Nya parken' }] }, { tool: 'delete_feature', id: '2', confirm: true }] });
    let said = c.rows().map((x) => x.querySelector('strong').textContent); assert.ok(said.length === 2 && said.every((x) => !/set_values|delete_feature/.test(x)), 'in words: ' + said.join(' | ')); assert.ok(c.rows()[0].textContent.includes('Nya parken'), c.rows()[0].textContent);
    assert.ok(c.box.querySelector('[data-approve-words]').textContent.includes(d.name)); await c.no();
    const wrong = await ask('change_layer', { dataset: d.id, steps: [{ tool: 'delete_feature', id: '99', confirm: true }] }); assert.ok(wrong.rows()[0].querySelector('.dm-error'), 'a step that cannot be done says so'); await wrong.no();
    const inner = { type: 'command', params: { command: 'apply_operation', args: { dataset: d.id, operation: 'rename_column', params: { column: 'namn', name: 'Slag' } } } };
    const loop = { type: 'if', params: { condition: '1 = 1' }, steps: [inner], otherwise: [{ type: 'command', params: { command: 'run_python', args: { code: 'print("dold")' } } }] };
    const plan = await ask('run_plan', { steps: JSON.stringify([inner, loop]) }); said = plan.rows().map((x) => x.textContent); assert.deepEqual(plan.rows().map((x) => x.getAttribute('data-approve-step')), ['1', '2', '2.1', '2.1']); assert.ok(said[3].includes(t('flows.branch.otherwise') + ': '), said[3]); assert.ok(said.some((x) => x.includes('print("dold")')) && said[0].includes(t('recipe.rename_column', { column: 'namn', name: 'Slag' })), said.join(' | ')); await plan.no();
    const make = await ask('create_flow', { name: 'Nytt', description: 'Byter namn', steps: JSON.stringify([inner]) }); assert.ok(make.rows()[0].textContent.includes(t('flows.step.asks')) && /Nytt/.test(make.box.textContent) && /Byter namn/.test(make.box.textContent), make.box.textContent); await make.no();
    const f = await flows.save({ name: 'Flöde att godkänna', steps: [inner] }); undo.push(() => flows.remove(f.id)); const flow = await ask('run_flow', { flow: f.id }, { source: 'flow' }); assert.ok(flow.box.textContent.startsWith(t('approve.flow')), 'a step of a flow asks in its own words'); assert.ok(flow.rows().length === 1 && flow.rows()[0].textContent.includes('Slag'), flow.box.textContent); await flow.no();
    const kept = await idb.putScript({ id: 'script_approve', updatedAt: new Date().toISOString(), name: 'Skript att godkänna', language: 'python', code: 'x = 1\nprint(x)' }); undo.push(() => idb.deleteScript(kept.id)); const script = await ask('run_script', { script: kept.id }, { source: 'code', language: 'R' }); assert.ok(script.box.textContent.startsWith(t('approve.from.code', { language: 'R' }))); assert.equal(script.box.querySelector('[data-approve-code]').textContent, 'x = 1\nprint(x)'); await script.no();
    return said.length + ' steps';
  }, 60000);

  test('approve: a step in an AI panel has all it holds beside its line in words when that is shortened', async (assert) => {
    await D.ensure(['bearbeta']); const steps = D.require('ui/bearbeta/change-steps'); const text = 'z'.repeat(300) + 'SLUT';
    const el = steps.whole({ tool: 'set_attribute', ids: [1], attribute: 'Name', value: text }); assert.ok(el && el.querySelector('summary').textContent === t('approve.content')); document.body.append(el);
    try { /** @type {any} */ (el).open = true; await waitFor(() => el.querySelector('pre').textContent.includes(text), 3000, 'all of it'); } finally { el.remove(); }
    assert.ok(steps.whole({ tool: 'x', ids: Array.from({ length: 40 }, (_x, i) => i) }) && !steps.whole({ tool: 'x', value: 'kort' }), 'only where the line does not say it');
    return 'ok';
  });

  test('approve: a question whose yes hands something out or lets an AI do something starts on its no', async (assert) => {
    await D.ensure(['flows', 'assistant', 'chat']); const overlays = D.require('ui/overlays'); const label = () => { const at = /** @type {any} */ (document.activeElement); const b = at && at.closest('dm-button'); return b && b.closest('dialog[open]') ? b.getAttribute('label') || b.textContent.trim() : at && at.tagName; };
    const shut = async (/** @type {Promise<any>} */ asked, /** @type {string} */ what, /** @type {string} */ no) => {
      const dlg = /** @type {HTMLDialogElement} */ (await waitFor(() => document.querySelector('dialog[open]'), 8000, what)); await new Promise((r) => setTimeout(r, 30));
      assert.equal(label(), no, what); /** @type {HTMLElement} */ (document.activeElement).click(); const got = await asked; assert.ok(!dlg.isConnected, what + ' is closed'); return got;
    };
    const image = { mime_type: 'image/gif', base64: 'R0lGODlhAQABAAAAACwAAAAAAQABAAA=', width: 1, height: 1 }; const picture = D.require('ui/picture-ask').ask;
    for (const photo of [true, false]) assert.equal(await shut(picture({ image, shows: 'Karta', photo, to: 'Program', datasets: ['Tomten'], lasts: !photo }), photo ? 'a photo' : 'a drawn picture', t('common.cancel')), false);
    const approve = D.require('ui/approve').approve; assert.equal(await shut(approve({ name: 'run_python' }, { code: 'print(1)' }, { source: 'bridge' }), 'code', t('common.cancel')), false);
    // While an AI works the approval has Stopp too, and that is not where it starts.
    const aiLog = D.require('data/ai-log'); const e = aiLog.begin({ name: 'set_values', title: 'Prov', by: { way: 'bridge', name: 'Prov' }, writes: true });
    try { assert.equal(await shut(approve({ name: 'run_python' }, { code: 'print(1)' }, { source: 'bridge' }), 'beside Stopp', t('common.cancel')), false); } finally { aiLog.end(e, { state: 'done' }); }
    assert.equal(await shut(overlays.dialog.confirm('Skicka?', { okLabel: 'Skicka', careful: 'clash.send' }), 'a careful confirmation', t('common.cancel')), false);
    // A box to tick beside such a question is not where it starts either. Every such question is opened in tests/careful.test.js.
    const box = document.createElement('input'); box.type = 'checkbox'; box.checked = true; const acts = () => [{ label: 'Nej', value: false }, { label: 'Ja', value: true, primary: true }];
    assert.equal(await shut(overlays.dialog.open({ title: 'Prov', careful: 'approve', body: box, actions: acts() }), 'beside a box', 'Nej'), false); assert.equal(box.checked, true);
    // The bridge offering an AI chat all there is in the app.
    assert.equal(await shut(D.require('ui/settings/chat').connect({}, { port: 8765, code: 'x' }), 'an AI chat', t('common.cancel')), false);
    assert.equal(await shut(overlays.dialog.confirm('Fortsätt?', { okLabel: 'Fortsätt' }), 'any other starts on its yes as before', 'Fortsätt'), true);
    return 'ok';
  }, 60000);

  test('approve: cleanup', async () => { for (const x of undo) await x().catch(() => {}); });
})();
