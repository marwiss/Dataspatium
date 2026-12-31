// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The strip over the view in Rita (P-2395): a change that waits is said there with Godkänn and Ta bort, what fails is said in the same
 * place, the person's own steps go in with one press and those of others are seen first. Python's part is stood in for; own test data.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base');

  test('change strip: a drawn change waits at the view, is refused there, approved there and taken away there (P-2395)', async (assert) => {
    const person = D.require('tests/person'); const { waitFor } = person; await D.ensure(['bearbeta', 'ai']);
    const ifcOps = D.require('data/ifc-ops'); const recipes = D.require('data/recipes'); const model = D.require('data/model'); const datasets = D.require('data/datasets');
    const real = { preview: ifcOps.previewChangeset, apply: recipes.apply }; const applied = /** @type {any[]} */ ([]); let tried = 0; let wrong = ''; let errors = 0; let bad = 0;
    const p = await person.start(); const store = p.shell.store; let id = '';
    const q = (/** @type {string} */ sel) => /** @type {any} */ (p.root.querySelector(sel));
    const strip = () => { const el = q('[data-model-waits]'); return el && !el.hidden ? el : null; };
    /** The strip is drawn anew when the steps change: its button is pressed once it is there. */
    const press = async (/** @type {string} */ part) => { (await waitFor(() => q(`[data-model-waits-${part}] button`), 5000, 'the button ' + part)).click(); };
    const lay = async (/** @type {number} */ dx, /** @type {string} */ from) => { store.set({ openModelAi: Object.assign({ datasetId: id, mode: 'change', steps: [{ tool: 'transform_elements', args: { ids: [wall], dx, dy: 0, dz: 0 } }] }, from ? { from } : {}) }); return waitFor(strip, 30000, 'the strip'); };
    let wall = 0;
    // The view as it stands now: a step given to it draws the page anew, with another element for the view, and the one before has no size any more.
    const size = () => { const b = q('.dm-model-host:not(.dm-model-plan)'); if (!b || !b.isConnected || !b._dmModel) return ''; const r = b.getBoundingClientRect(); return `${Math.round(r.width)} x ${Math.round(r.height)}`; };
    /** Its size once it is drawn and has been the same for half a second. */
    const settled = async (/** @type {string} */ what) => { let was = ''; let since = performance.now(); return waitFor(() => { const now = size(); if (now !== was) { was = now; since = performance.now(); } return now && performance.now() - since > 500 ? now : null; }, 60000, what); };
    try {
      const ds = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Remsan'); id = ds.id;
      const bytes = (await model.original(id)).bytes; wall = Number((await model.rowsOf(id, "select id from data where typ like 'IfcWall%' order by id"))[0].id);
      ifcOps.previewChangeset = async (/** @type {any} */ _id, /** @type {any[]} */ steps = []) => { tried++; if (wrong) throw new Error(wrong); if (bad) errors = steps.some((x) => x.dx === bad) ? 1 : 0; return { bytes: bytes.slice(), report: { steps: (steps.length ? steps : [0]).map((_x, i) => ({ step: i + 1, tool: 'transform_elements', made: [], resources: [], more: 0, instances: 0, created: [], changed: [wall], deleted: [] })), created: [], changed: [{ id: wall }], deleted: [], errors, findings: errors ? [{ level: 'error', message: 'fel', ifc_class: 'IfcWall', id: wall }] : [] } }; };
      recipes.apply = async (/** @type {string} */ to, /** @type {string} */ op) => { applied.push([to, op]); return { report: {} }; };
      await waitFor(() => store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'listed');
      store.set({ selectedId: id }); await p.shell.activate('rita');
      const before = await settled('the view'); assert.equal(strip(), null, 'nothing waits');
      const el = await lay(0.5, ''); assert.ok(el.textContent.includes(t('rita.strip', { n: 1 })), el.textContent);
      assert.equal(q('[data-model-waits-approve]').textContent.trim(), t('ai.change.approve'));
      assert.equal(await settled('the view with the strip'), before, 'the view keeps its size'); assert.equal(strip(), el, 'the strip still there');
      // The strip itself takes no room from the view: the same without it, in the same layout.
      el.hidden = true; const without = size(); el.hidden = false; assert.equal(without, size(), 'the strip lies over the view');
      const at = el.getBoundingClientRect(); const view = q('[data-model-pane]').getBoundingClientRect(); assert.ok(at.width > 0 && at.left >= view.left && at.right <= view.right && at.top >= view.top, 'inside the view');
      if (innerWidth < 1100) for (const b of el.querySelectorAll('button')) assert.ok(b.getBoundingClientRect().height >= 43.5, 'room for a finger: ' + b.textContent);

      // Ändringar has the same rule as the strip: one's own steps are approved with one press there too.
      await press('show'); await waitFor(() => q('.dm-right [data-ai-approve]'), 10000, 'Godkänn in Ändringar'); assert.ok(!q('.dm-right [data-ai-approve]').hasAttribute('disabled'), 'not grey for what was drawn'); if (innerWidth < 1100) q('.dm-shell').setAttribute('data-right', 'closed');

      // What the core refuses is said in the strip, and nothing is made.
      wrong = 'Väggen får inte plats'; await press('approve'); await waitFor(() => strip() && q('[data-model-waits-said="error"]') && strip().textContent.includes(wrong), 20000, 'the refusal'); assert.equal(applied.length, 0);
      // An error in the result stops it too.
      wrong = ''; errors = 1; await press('approve'); await waitFor(() => strip() && strip().textContent.includes(t('ai.change.findings', { n: 1 })), 20000, 'the finding'); assert.equal(applied.length, 0); assert.ok(!!(q('[data-model-waits-approve]') && q('[data-model-waits-approve]').hasAttribute('disabled')));
      const high = q('[data-model-waits-show] button').getBoundingClientRect().height; assert.ok(strip().getBoundingClientRect().height <= 2 * high + 28, 'two lines at the most: ' + strip().getBoundingClientRect().height + ' px with buttons of ' + high); assert.equal(q('[data-model-waits-said]').getAttribute('data-tip'), t('ai.change.findings', { n: 1 }), 'the whole of it in the tip');
      // What it was found in is marked in the drawing, and not by its colour alone.
      await waitFor(() => q('.dm-model-host [data-model-faults="1"]'), 10000, 'the mark in the view');
      // The sign's disc has the very colour of faults: no other part of the picture is without shade.
      const hex = getComputedStyle(document.documentElement).getPropertyValue('--dm-error').trim(); const want = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); const hd = /** @type {any} */ (Array.from(p.root.querySelectorAll('.dm-model-host')).find((/** @type {any} */ x) => x._dmModel))._dmModel;
      let alike = 0; const paper = document.createElement('canvas'); const ink = /** @type {any} */ (paper.getContext('2d')); const unseen = hd.onView(() => {
        const c = hd.renderer.domElement; paper.width = c.width; paper.height = c.height; ink.drawImage(c, 0, 0); const px = ink.getImageData(0, 0, c.width, c.height).data; alike = 0; for (let i = 0; i < px.length; i += 4) if (want.every((v, k) => Math.abs(px[i + k] - v) <= 4)) alike++;
      });
      try { hd.fit([wall]); await waitFor(() => alike > 60, 5000, 'the sign'); } catch (_err) { /* said below */ } finally { unseen(); } assert.ok(alike > 60, `the disc in ${hex}: ${alike} pixels`);
      // Away with it, once asked.
      await press('remove'); const yes = await waitFor(() => /** @type {any} */ (document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="danger"] button')), 5000, 'the question'); assert.equal(yes.textContent.trim(), t('rita.strip.remove')); yes.click();
      await waitFor(() => !strip(), 10000, 'the strip gone with the change');

      // One step at fault among several: the thing is marked in the drawing, so the strip says the cause alone, and the tip and a screen reader which thing it is.
      bad = 0.75; store.set({ openModelAi: { datasetId: id, mode: 'change', steps: [0.25, bad].map((dx) => ({ tool: 'transform_elements', args: { ids: [wall], dx, dy: 0, dz: 0 } })) } }); await waitFor(() => strip() && strip().textContent.includes(t('rita.strip', { n: 2 })), 30000, 'two that wait'); await press('approve'); await waitFor(() => q('[data-model-waits-drop="2"]'), 20000, 'the second at fault');
      const line = q('[data-model-waits-said]'); const whole = t('changes.check.fault.why', { step: '2', why: `IfcWall #${wall}: fel` }); const shown = line.querySelector('[aria-hidden="true"]'); assert.equal((shown || line).textContent, t('changes.check.fault.cause', { step: '2', why: 'fel' })); assert.equal(line.getAttribute('data-tip'), whole); assert.equal(line.querySelector('.dm-visually-hidden').textContent, whole, 'said whole to a screen reader');
      bad = 0; errors = 0; await press('drop'); await waitFor(() => { const b = q('[data-model-waits-remove]'); return b && !b.hasAttribute('disabled') && !q('[data-model-waits-drop]'); }, 20000, 'the other one left'); await press('remove'); (await waitFor(() => /** @type {any} */ (document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="danger"] button')), 5000, 'the question once more')).click(); await waitFor(() => !strip(), 10000, 'nothing waits again');

      // One's own: one press tries it and writes it in.
      errors = 0; tried = 0; await lay(0.25, ''); await press('approve'); await waitFor(() => applied.length === 1 && !strip(), 30000, 'approved'); assert.deepEqual([applied[0], tried], [[id, 'ifc_changeset'], 1]);
      // A press whose steps are not the same any more once they are tried is not lost without a word (P-2603): another step came, or the panel was closed.
      const held = ifcOps.previewChangeset; const told = (key) => Array.from(document.querySelectorAll('.dm-toast')).some((x) => x.textContent.includes(t(key))); let go = () => {}; ifcOps.previewChangeset = async () => { await new Promise((r) => { go = () => r(0); }); return held(); };
      await lay(0.25, ''); const many = strip().textContent; await press('approve'); await waitFor(() => tried === 1 && !!(q('[data-model-waits-approve]') && q('[data-model-waits-approve]').hasAttribute('disabled')), 10000, 'being tried');
      store.set({ openModelAi: { datasetId: id, mode: 'change', steps: [{ tool: 'transform_elements', args: { ids: [wall], dx: 0, dy: 0.5, dz: 0 } }] } }); await waitFor(() => strip() && q('[data-ai-changes]') ? q('[data-ai-changes]').children.length === 2 : false, 10000, 'the second step: ' + many); go();
      await waitFor(() => told('changes.approve.changed'), 10000, 'said'); assert.equal(applied.length, 1, 'nothing approved'); await waitFor(() => (q('[data-model-waits-approve]') && !q('[data-model-waits-approve]').hasAttribute('disabled')), 10000, 'to be pressed again');
      // A redraw between the press and the release leaves the button there, so that the browser gives it its click.
      const button = q('.dm-right [data-ai-approve] button'); button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1 })); store.set({ openModelAi: { datasetId: id, mode: 'change', steps: [{ tool: 'transform_elements', args: { ids: [wall], dx: 0, dy: 0, dz: 0.5 } }] } }); await waitFor(() => strip() && strip().textContent.includes(t('rita.strip', { n: 3 })), 10000, 'three'); assert.ok(button.isConnected && q('[data-ai-changes]').children.length === 2, 'the list waits for the release');
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1 })); await waitFor(() => !button.isConnected && q('[data-ai-changes]').children.length === 3, 10000, 'and is drawn then');
      await press('approve'); await waitFor(() => !!(q('[data-model-waits-approve]') && q('[data-model-waits-approve]').hasAttribute('disabled')), 10000, 'tried again'); await p.shell.activate('hantera'); go(); await waitFor(() => told('changes.approve.lost') || applied.length === 2, 20000, 'the panel closed: said or approved'); ifcOps.previewChangeset = held;
      if (applied.length === 1) { await p.shell.activate('rita'); await waitFor(strip, 30000, 'the steps are still there'); await press('approve'); await waitFor(() => applied.length === 2 && !strip(), 30000, 'approved'); } else await p.shell.activate('rita'); applied.length = 1;
      // Steps read from a file are seen first, and then approved.
      const inList = () => /** @type {any} */ (q('.dm-right [data-ai-approve]'));
      await lay(0.75, 'sheet'); if (inList()) assert.ok(inList().hasAttribute('disabled'), 'Ändringar asks for the preview too'); assert.equal(q('[data-model-waits-approve]').textContent.trim(), t('ai.change.preview')); await press('approve');
      await waitFor(() => strip() && q('[data-model-waits-approve]').textContent.trim() === t('ai.change.approve') && (q('[data-model-waits-approve]') && !q('[data-model-waits-approve]').hasAttribute('disabled')), 30000, 'shown'); assert.equal(applied.length, 1, 'only shown');
      await press('show'); await waitFor(() => { const r = q('.dm-right [data-model-inspector-section="changes"]'); return r && r.getClientRects().length > 0; }, 10000, 'the steps in the inspector');
      await press('approve'); await waitFor(() => applied.length === 2 && !strip(), 30000, 'approved too');

      // What is pressed is named with its measures in the same corner, and they stand first in the inspector (P-2398).
      await p.shell.activate('hantera'); store.set({ selectedId: id, openElement: { datasetId: id, id: wall } }); await p.shell.activate('rita');
      // The length is known at once and the height once the wall's form is read.
      const height = t('model.shape.measure.height'); const said = await waitFor(() => { const x = q('[data-model-said]'); return x && !x.hidden && x.textContent.includes(height.toLowerCase()) ? x : null; }, 60000, 'the measures at the press'); assert.ok(said.textContent.includes(' · '), said.textContent);
      await waitFor(() => { const x = q('[data-model-measures]'); return x && x.getAttribute('data-model-measures').includes('height') && x.textContent.includes(height); }, 10000, 'the same first in the inspector');
    } finally {
      Object.assign(ifcOps, { previewChangeset: real.preview }); Object.assign(recipes, { apply: real.apply });
      for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close();
      await p.leave(); if (id) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 180000);
})();
