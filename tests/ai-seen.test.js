// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of how what an AI does is told and seen (P-3116, P-3117, P-3118): the log and the question say the change in the app's words,
 * with what was sent under Fler alternativ; what is new inside a house is seen through its walls while it is marked, and the walls can
 * still be picked; what a sending came to is brought into view with the focus. Made-up data, nothing on the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('dataspatium.ai.follow');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets'); const marks = D.require('data/ai-marks');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  /** @param {() => any} fn @param {number} ms @param {string} what */
  async function waitFor(fn, ms, what) { for (const until = performance.now() + ms; ;) { const v = await fn(); if (v) return v; if (performance.now() > until) throw new Error('timeout waiting for ' + what); await wait(40); } }
  /** A closed house of boxes with a column in its middle. */
  async function house() {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'hus.ifc' }); const wall = (/** @type {string} */ n, /** @type {number[]} */ at, /** @type {number[]} */ size) => m.add(`IFCWALL('${m.G()}',$,'${n}',$,$,#${m.place(at[0], at[1])},#${m.box(size[0], size[1], 3)},$,$)`);
    const walls = [wall('Söder', [0, -3], [8, 0.2]), wall('Norr', [0, 3], [8, 0.2]), wall('Väster', [-4, 0], [0.2, 6]), wall('Öster', [4, 0], [0.2, 6])];
    const roof = m.add(`IFCSLAB('${m.G()}',$,'Tak',$,$,#${m.place(0, 0, 3)},#${m.box(8.4, 6.4, 0.2)},$,.ROOF.)`); const column = m.add(`IFCCOLUMN('${m.G()}',$,'Pelare hall',$,$,#${m.place(0, 0)},#${m.box(0.3, 0.3, 2.8)},$,$)`);
    m.contain(m.storeys[0], [...walls, roof, column]); const d = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Slutet hus'); return { d, walls, roof, column };
  }

  test('ai seen: the log and the question say what a change does in words, and what was sent stands under Fler alternativ (P-3117)', async (assert) => {
    await D.ensure(['bearbeta', 'ai', 'draw', 'flows'], () => null); const log = D.require('data/ai-log'); await log.clear(); const { d, walls, column } = await house(); const commands = D.require('data/commands'); const { approve } = D.require('ui/approve');
    const by = { way: 'bridge', name: 'Provprogrammet', version: '1' };
    const ask = async (/** @type {any[]} */ steps, /** @type {(box: HTMLElement) => void} */ look, note = 'Pelaren behövs inte.') => {
      const going = commands.run('change_model', { dataset: d.id, steps: JSON.stringify(steps), note }, { ai: true, by, approve: (/** @type {any} */ c, /** @type {any} */ a) => approve(c, a, { source: 'bridge', client: by }) });
      const box = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('dialog[open] [data-assistant-approve="change_model"]'), 30000, 'the question')); await waitFor(() => log.running().some((/** @type {any} */ e) => e.asking && e.steps), 10000, 'the words in the log'); look(box);
      const dlg = /** @type {any} */ (box.closest('dialog')); const no = Array.from(dlg.querySelectorAll('.dm-dialog-actions button')).find((x) => x.textContent.trim() === t('common.cancel')); no.click(); await going; return (await log.list()).entries.find((/** @type {any} */ e) => e.command === 'change_model');
    };
    try {
      const one = await ask([{ tool: 'delete_elements', ids: [column], confirm: true }], (box) => {
        const row = box.querySelector('[data-approve-step]'); assert.ok(/Pelare hall/.test(row.querySelector('strong').textContent)); const more = /** @type {any} */ (row.querySelector('details[data-approve-sent]'));
        assert.ok(more && !more.open && /ids: \[/.test(more.textContent) && !row.querySelector('[data-approve-unsaid]'), 'what was sent, folded in: ' + row.innerHTML.slice(0, 500)); assert.ok(box.textContent.includes(t('approve.arg.note') + ': Pelaren') && !/note:/.test(box.textContent), 'its explanation by a word of the app'); const whole = box.querySelector('details[data-approve-whole]'); assert.ok(whole.querySelector('summary').textContent === t('approve.more.whole') && whole.getBoundingClientRect().top - whole.parentElement.getBoundingClientRect().top < 2, 'the last one says that it is the whole command, with no empty line above it');
      });
      assert.ok(/Pelare hall/.test(one.title) && one.title !== t('commands.do.change_model', { n: 1 }) && one.steps.length === 1, JSON.stringify(one)); assert.equal(log.running().length, 0);
      const two = await ask([{ tool: 'set_attributes', items: [{ id: walls[0], name: 'Fasad' }] }, { tool: 'delete_elements', ids: [column], confirm: true }], () => {}); assert.ok(two.title === t('ailog.steps.more', { what: two.steps[0], n: 1 }) && two.steps.length === 2, two.title);
      // A long text, which the words shorten, stands open; a number the words do not say is told of.
      await ask([{ tool: 'set_attributes', items: [{ id: walls[0], name: 'x'.repeat(120) }] }], (box) => assert.ok(/** @type {any} */ (box.querySelector('details[data-approve-sent]')).open, 'a long one is open'));
      await ask([{ tool: 'assign', ids: [column], material: 'steel', category: 'steel' }, { tool: 'set_properties', ids: [column], pset: 'Pset_ColumnCommon', properties: [{ name: 'LoadBearing', value: true }] }], (box) => {
        assert.ok(!/steel.*\(/i.test(box.querySelector('[data-approve-step] strong').textContent), 'a material is not said twice: ' + box.querySelector('[data-approve-step] strong').textContent); assert.ok(!box.querySelector('[data-approve-unsaid]'), 'the words say a property and its yes');
      });
      const root = document.createElement('div'); document.body.append(root); const view = D.require('ui/ai/ai-log-view').create({ leftPage: () => false, aiWork: {} }); root.append(view.el);
      try { await view.setShown(true); const row = /** @type {HTMLElement} */ (root.querySelectorAll('[data-ai-entry="change_model"]')[2]); assert.equal(row.querySelector('.dm-ailog-what strong').textContent, two.title); const sent = /** @type {any} */ (row.querySelector('[data-ai-sent]')); assert.ok(!sent.open && sent.textContent.includes('change_model') && row.textContent.includes('2. ' + two.steps[1]), row.textContent); } finally { root.remove(); }
    } finally { for (const x of document.querySelectorAll('dialog[open]')) /** @type {any} */ (x).close(); await log.clear(); marks.clear(); await datasets.remove(d.id); }
    return 'ok';
  }, 120000);

  test('ai seen: a new column inside a closed house is seen through its walls while it is marked, and the walls are picked as before (P-3118)', async (assert) => {
    await D.ensure(['bearbeta', 'ai', 'draw', 'flows'], () => null); const { d, walls, column } = await house();
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; top:0; width:1400px; height:900px;'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search); let shell = /** @type {any} */ (null);
    try {
      shell = await D.require('app').start(root); shell.store.set({ selectedId: d.id }); await shell.activate('bearbeta'); const host = () => { const x = root.querySelector('.dm-model-host:not(.dm-model-plan)'); return x && /** @type {any} */ (x)._dmModel; };
      const hd = await waitFor(() => host() && host().shownIds().length === 6 && host(), 60000, 'the house'); assert.equal(hd.through(), 0); const view = hd.view(); const all = hd.shownIds().length;
      const middle = () => { const at = hd.renderer.domElement.getBoundingClientRect(); return hd.pickAt(at.width / 2, at.height / 2); }; const hit = middle(); assert.ok(hit && hit !== column, 'the column is hidden: ' + hit);
      assert.deepEqual(hd.coveredFrom([column], []), [column], 'covered'); assert.equal(hd.coveredFrom([], [walls[0], walls[1], walls[2], walls[3]].filter((id) => id === hit)), null, 'what stands in front is not');
      marks.add(d.id, { by: 'elements', kinds: { [column]: 'added' } }); await waitFor(() => hd.through() === 1, 10000, 'seen through'); assert.deepEqual(hd.view(), view, 'the camera stands'); assert.equal(hd.shownIds().length, all, 'all are shown still'); assert.equal(middle(), hit, 'and picked');
      // One in front changed too: it keeps its colour, but lets the new one through.
      marks.add(d.id, { by: 'elements', kinds: { [hit]: 'changed' } }); await wait(600); assert.equal(hd.through(), 1, 'the new one alone is solid');
      marks.clear(d.id); await waitFor(() => hd.through() === 0, 10000, 'solid again without the marks');
      marks.add(d.id, { by: 'elements', kinds: { [hit]: 'changed' } }); await wait(900); assert.equal(hd.through(), 0, 'what is seen needs nothing');
    } finally { marks.clear(); if (shell && shell.active && shell.active.deactivate) shell.active.deactivate(); root.remove(); history.replaceState(null, '', location.pathname + location.search); await datasets.flushSaves(); await datasets.remove(d.id); }
    return 'ok';
  }, 120000);
})();
